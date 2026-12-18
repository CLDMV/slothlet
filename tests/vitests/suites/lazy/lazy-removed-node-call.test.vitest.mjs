/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-call.test.vitest.mjs
 *	@Date: 2026-12-17T23:38:38-08:00 (1797579518)
 *	@Author: Shinrai <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:44:52-08:00 (1797579892)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call on a runtime-written node under a folder that is later removed answers the same in lazy mode as in eager mode (#1528).
 *
 * @description
 * Fixture (written at run time): `d1/d2/leaf.mjs` exporting `f()` and `d1/d2/d3/deep.mjs` exporting `deep()`. A node is
 * written onto `api.d1.d2.d3` at runtime (`w3`), held, the folder is reloaded and `d1` is removed; the held node is
 * called afterwards. Eager answers the call; lazy used to throw (`TypeError`) when the reload's re-point walk had
 * reached the held node: the read found the path gone and invalidated the wrapper, wiping the runtime write it held,
 * where eager's kept node is only marked removed and keeps answering its members as plain JavaScript (#726). Both
 * modes answer the call once the node has loaded (#1528).
 * @module tests/vitests/suites/lazy/lazy-removed-node-call
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-removed-node-call");
const BASE = path.join(ROOT, "base");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "d1", "d2", "d3"), { recursive: true });
	writeFileSync(path.join(BASE, "d1", "d2", "leaf.mjs"), `export function f() {\n\treturn "leaf";\n}\n`);
	writeFileSync(path.join(BASE, "d1", "d2", "d3", "deep.mjs"), `export function deep() {\n\treturn "deep";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * Run the issue's shape: preload the tree, write a node under `d1.d2.d3` at runtime, hold it, reload and remove, then
 * call the held node's function.
 * @param {object} api - The api.
 * @param {string} reload - The reload path.
 * @returns {Promise<unknown>} What the call answered, or `ERR:<code|name>` when it threw.
 */
async function removedNodeCall(api, reload) {
	await api.d1.d2.leaf.f();
	api.d1.d2.d3.w3 = { q: () => "q" };
	const w3 = api.d1.d2.d3.w3;
	await api.slothlet.api.reload(reload);
	await api.slothlet.api.remove("d1");
	try {
		return await w3.q();
	} catch (error) {
		return "ERR:" + (error?.code ?? error?.constructor?.name ?? String(error));
	}
}

describe.each(configs)("removed runtime-written node under a removed folder (#1528) $name", ({ mode, runtime }) => {
	for (const reload of ["d1.d2", "d1"]) {
		for (const perms of [false, true]) {
			it(`answers the held call the same as eager (reload ${reload}, perms ${perms})`, async () => {
				const api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					api: { mutations: { add: true, remove: true, reload: true } },
					...(perms ? { permissions: { mode: "on" } } : {})
				});
				try {
					// Eager answers the call: the node is held as plain JavaScript once loaded (#726). Lazy answers
					// the same call once loaded (#1528).
					expect(await removedNodeCall(api, reload)).toBe("q");
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	}
});
