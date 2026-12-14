/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-frozen-export.test.vitest.mjs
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
 * @fileoverview A write kept across a reload goes on before the reloaded file's own closing of its export, as eager mode
 * puts it (#1517): a member written onto an object the file exports, then a reload after which the file freezes, seals or
 * closes that object to extension, is on the object afterwards, which is closed with it. A lazy node answers as the eager twin
 * built from the same files does, for every kind of closing.
 * @module tests/vitests/suites/lazy/reload-kept-frozen-export
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-frozen-export");
const FILE = path.join(ROOT, "m", "q", "f.mjs");
const SIBLING = path.join(ROOT, "m", "o", "s.mjs");

const CLOSINGS = [
	["freeze", "Object.freeze"],
	["seal", "Object.seal"],
	["preventExtensions", "Object.preventExtensions"]
];

/**
 * Write the file: the export open, or closed by `closing`.
 * @param {string|null} closing - The call that closes the export, or null to leave it open.
 * @returns {void}
 */
function writeFile(closing) {
	mkdirSync(path.dirname(FILE), { recursive: true });
	const object = "{ a: 1 }";
	writeFileSync(FILE, `export const x = ${closing === null ? object : `${closing}(${object})`};\n`);
	mkdirSync(path.dirname(SIBLING), { recursive: true });
	writeFileSync(SIBLING, `export const s = ${closing === null ? 1 : 2};\n`);
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * What a node answers about the export after the steps: how it is closed, its members, and the member written before the reload.
 * @param {"eager"|"lazy"} mode - The mode.
 * @param {"async"|"live"} runtime - The runtime.
 * @param {string} closing - The call the reloaded file closes its export with.
 * @returns {Promise<{frozen: boolean, sealed: boolean, extensible: boolean, keys: string[], z: *}>} The answers.
 */
async function answers(mode, runtime, closing) {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "base"), { recursive: true });
	writeFile(null);
	const api = await slothlet({ base: path.join(ROOT, "base"), mode, runtime, silent: true });
	try {
		await api.slothlet.api.add("m", path.join(ROOT, "m"), { id: "m" });
		// The export is read, so the node over it is built open, then a member is written onto it.
		void api.m.q.f.x.a;
		api.m.q.f.x.z = "A";
		writeFile(closing);
		await api.slothlet.api.reload("m.o");
		// A lazy node answers once it has loaded, as an await of it settles.
		await api.m.q.f;
		const x = api.m.q.f.x;
		return { frozen: Object.isFrozen(x), sealed: Object.isSealed(x), extensible: Object.isExtensible(x), keys: Object.keys(x), z: x.z };
	} finally {
		await api.slothlet.shutdown();
	}
}

describe.each(["async", "live"])("a write kept across a reload goes on before the file closes its export (#1517) — %s", (runtime) => {
	it.each(CLOSINGS)("a lazy node answers as eager does when the reloaded file calls %s", async (_name, closing) => {
		const eager = await answers("eager", runtime, closing);
		const lazy = await answers("lazy", runtime, closing);
		expect(lazy).toEqual(eager);
		// The member is on the object, which the reload's own closing then took in.
		expect(lazy.z).toBe("A");
		expect(lazy.keys).toEqual(["a", "z"]);
	});
});
