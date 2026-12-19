/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-call.test.vitest.mjs
 *	@Date: 2026-12-17T23:38:38-08:00 (1797579518)
 *	@Author: Shinrai <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:10:04-08:00 (1797653404)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call on a runtime-written node a removal took answers the same in lazy mode as in eager mode (#1528).
 *
 * @description
 * Fixture (written at run time): `base/d1/d2/leaf.mjs` exporting `f()`, `base/d1/d2/d3/deep.mjs` exporting `deep()`,
 * and `add/sub/x.mjs` exporting `x()` for a module mounted by id. A node is written onto the tree at runtime, held, the
 * folder above it is reloaded and then removed; the held node is called afterwards — before the reload, after it, and
 * after the removal. Eager answers the call at every step; lazy used to throw (`TypeError`): the read through the held
 * wrapper forwarded to the live tree, found the path gone, and invalidated the wrapper — wiping the runtime write it
 * held — where eager's kept node is only marked removed and keeps answering its members as plain JavaScript (#726).
 * The same holds when the removal is of the module by its id rather than by its path (lazy lost the write on the
 * id's where eager answers both), when the removed path is re-added or a full reload follows (a kept node
 * stops forwarding, so the tree that appears at the path again is not read for it — on a re-add, the write put at
 * the path on the tree that came back answers there, not through the held node), and when an older removal of the
 * node's own path is in the history below a newer removal of a folder above it (#1528).
 * @module tests/vitests/suites/lazy/lazy-removed-node-call
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-removed-node-call");
const BASE = path.join(ROOT, "base");
const ADD = path.join(ROOT, "add");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "d1", "d2", "d3"), { recursive: true });
	mkdirSync(path.join(ADD, "sub"), { recursive: true });
	writeFileSync(path.join(BASE, "d1", "d2", "leaf.mjs"), `export function f() {\n\treturn "leaf";\n}\n`);
	writeFileSync(path.join(BASE, "d1", "d2", "d3", "deep.mjs"), `export function deep() {\n\treturn "deep";\n}\n`);
	writeFileSync(path.join(ADD, "sub", "x.mjs"), `export function x() {\n\treturn "x";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * What a call answered, or `ERR:<code|name>` when it threw.
 * @param {function(): Promise<*>|*} call - The call.
 * @returns {Promise<*>} What it answered.
 */
async function answered(call) {
	try {
		return await call();
	} catch (error) {
		return "ERR:" + (error?.code ?? error?.constructor?.name ?? String(error));
	}
}

/**
 * Run the issue's shape: preload the tree, write a node under `d1.d2.d3` at runtime, hold it, and call it before the
 * reload, after the reload, and after the removal of `d1`.
 * @param {object} api - The api.
 * @param {string} reload - The reload path.
 * @returns {Promise<{before: *, afterReload: *, afterRemove: *}>} What the call answered at each step.
 */
async function removedNodeCall(api, reload) {
	await api.d1.d2.leaf.f();
	api.d1.d2.d3.w3 = { q: () => "q" };
	const w3 = api.d1.d2.d3.w3;
	const before = await answered(() => w3.q());
	await api.slothlet.api.reload(reload);
	const afterReload = await answered(() => w3.q());
	await api.slothlet.api.remove("d1");
	const afterRemove = await answered(() => w3.q());
	return { before, afterReload, afterRemove };
}

describe.each(configs)("removed runtime-written node under a removed folder (#1528) $name", ({ mode, runtime }) => {
	for (const reload of ["d1.d2", "d1"]) {
		for (const perms of [false, true]) {
			it(`answers the held call the same as eager, before the reload, after it and after the removal (reload ${reload}, perms ${perms})`, async () => {
				const api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					api: { mutations: { add: true, remove: true, reload: true } },
					...(perms ? { permissions: { mode: "on" } } : {})
				});
				try {
					// Eager answers the call at every step: the node is held as plain JavaScript once loaded (#726).
					// Lazy answers the same call at every step (#1528).
					expect(await removedNodeCall(api, reload)).toEqual({ before: "q", afterReload: "q", afterRemove: "q" });
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	}
});

/**
 * Write a node under a mounted module at runtime, hold it, reload the module and remove it — by its id, or by its
 * path — then call the held node's function.
 * @param {object} api - The api.
 * @param {string} removeAs - What the removal names: the module's id, or its mount path.
 * @returns {Promise<*>} What the call answered.
 */
async function removedModuleCall(api, removeAs) {
	await api.slothlet.api.add("m", ADD, { id: "modm" });
	await api.m.sub.x();
	api.m.sub.w = { q: () => "q" };
	const held = api.m.sub.w;
	await api.slothlet.api.reload("m");
	await api.slothlet.api.remove(removeAs);
	return answered(() => held.q());
}

describe.each(configs)("a module removed by its id or its path keeps the runtime write under it (#1528) $name", ({ mode, runtime }) => {
	for (const removeAs of ["modm", "m"]) {
		for (const perms of [false, true]) {
			it(`answers the held call the same however the module is removed (remove ${removeAs}, perms ${perms})`, async () => {
				const api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					api: { mutations: { add: true, remove: true, reload: true } },
					...(perms ? { permissions: { mode: "on" } } : {})
				});
				try {
					// The plain-JS answer is the write: removal by path keeps it in both modes, and removal by the
					// module's id keeps it the same way (#1528).
					expect(await removedModuleCall(api, removeAs)).toBe("q");
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	}
});

/**
 * Load the tree, write a node under `d1.d2.d3` at runtime and hold it, reload `d1.d2` — which re-points the held node
 * — and remove `d1`. Then either re-add the path — with the held node touched first or not — or reload the instance
 * whole. On a re-add, a different write is then put at the path on the tree that came back, and both it and the held
 * node are called: the held node answers its own write, not the one the new tree holds. A full reload's replay puts
 * the held node's own write back at the path, so the tree's answer does not tell the two apart there and only the
 * held call is taken.
 * @param {object} api - The api.
 * @param {"untouched"|"touched"|"reloaded"} after - What follows the removal.
 * @returns {Promise<{held: *, tree: *}>} What the held node and, on a re-add, the tree's node at the path answered.
 */
async function keptAfterReAddOrReloadCall(api, after) {
	await api.d1.d2.leaf.f();
	await api.d1.d2.d3.deep();
	api.d1.d2.d3.w3 = { q: () => "q" };
	const w3 = api.d1.d2.d3.w3;
	await api.slothlet.api.reload("d1.d2");
	await api.slothlet.api.remove("d1");
	if (after === "touched") await answered(() => w3.q());
	if (after === "reloaded") await api.slothlet.api.reload();
	else await api.slothlet.api.add("d1", path.join(BASE, "d1"));
	if (after === "reloaded") return { held: await answered(() => w3.q()) };
	api.d1.d2.d3.w3 = { q: () => "new" };
	return { held: await answered(() => w3.q()), tree: await answered(() => api.d1.d2.d3.w3.q()) };
}

describe.each(configs)("a node a removal kept answers across a re-add at its path and a reload (#1528) $name", ({ mode, runtime }) => {
	for (const after of ["untouched", "touched", "reloaded"]) {
		for (const perms of [false, true]) {
			it(`answers the held call the same as eager (${after}, perms ${perms})`, async () => {
				const api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					api: { mutations: { add: true, remove: true, reload: true } },
					...(perms ? { permissions: { mode: "on" } } : {})
				});
				try {
					// Once the removal has marked the node kept it answers itself: the tree that appears at its path
					// again — a re-add, or the reload's rebuild — is not read for it, as eager's kept node does not
					// read it (#1528). On a re-add the write at the path afterwards tells the two apart: the tree's
					// node answers it, the held node keeps answering its own write.
					expect(await keptAfterReAddOrReloadCall(api, after)).toEqual(after === "reloaded" ? { held: "q" } : { held: "q", tree: "new" });
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	}
});

/**
 * Remove the node's own path, write it again, reload the folder above it and remove that folder: the older removal of
 * the node's own path does not decide what the newer folder's removal took.
 * @param {object} api - The api.
 * @returns {Promise<*>} What the call answered.
 */
async function olderOwnRemovalCall(api) {
	await api.d1.d2.leaf.f();
	await api.d1.d2.d3.deep();
	api.d1.d2.d3.w3 = { q: () => "old" };
	await api.slothlet.api.remove("d1.d2.d3.w3");
	api.d1.d2.d3.w3 = { q: () => "q" };
	const w3 = api.d1.d2.d3.w3;
	await api.slothlet.api.reload("d1.d2");
	await api.slothlet.api.remove("d1");
	return answered(() => w3.q());
}

describe.each(configs)("an older removal of the node's own path does not undo a newer folder's (#1528) $name", ({ mode, runtime }) => {
	for (const perms of [false, true]) {
		it(`answers the held call the same as eager (perms ${perms})`, async () => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				api: { mutations: { add: true, remove: true, reload: true } },
				...(perms ? { permissions: { mode: "on" } } : {})
			});
			try {
				// The LATEST removal naming the node's path or a folder above it decides: the folder's removal took
				// the node with it, so it is kept, as eager's is (#1528).
				expect(await olderOwnRemovalCall(api)).toBe("q");
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
});
