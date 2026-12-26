/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-call.test.vitest.mjs
 *	@Date: 2026-12-17T23:38:38-08:00 (1797579518)
 *	@Author: Shinrai <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:35:53-08:00 (1798248953)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A runtime-written node a removal took is dead, however it was removed and whatever the mode (#1528).
 *
 * @description
 * Fixture (written at run time): `base/d1/d2/leaf.mjs` exporting `f()`, `base/d1/d2/d3/deep.mjs` exporting `deep()`,
 * and `add/sub/x.mjs` exporting `x()` for a module mounted by id. A node is written onto the tree at runtime and held,
 * and what it was written under is then removed: a folder above it, or the whole module by its path or by its id. A
 * write held by reference dies with what was removed, as a function or a node taken before the removal does: calling a
 * member throws a `TypeError` and its data reads `undefined`, in eager and in lazy mode, with or without a reload in
 * between, and also after something is added and written at the same path again (#625). A node stored under the removed
 * folder from another place is not part of it and stays whole.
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

/** What a held write answers once it is gone. */
const GONE = { call: "ERR:TypeError", data: undefined, taken: "ERR:TypeError" };

/** @returns {object} A node to write: a method and a piece of plain data. */
const written = (answer = "q") => ({ q: () => answer, n: 7 });

/**
 * What a held node answers: a call of its method, its plain data, and a call of the function taken off it earlier.
 * @param {object} held - The held node.
 * @param {Function} fn - The function taken off it.
 * @returns {Promise<{call: *, data: *, taken: *}>} The answers.
 */
async function heldAnswers(held, fn) {
	return { call: await answered(() => held.q()), data: held.n, taken: await answered(() => fn()) };
}

/**
 * Boot an instance for a case, run it, and shut the instance down.
 * @param {{mode: string, runtime: string, perms: boolean}} options - The configuration.
 * @param {function(object): Promise<void>} run - The case.
 * @returns {Promise<void>}
 */
async function withApi({ mode, runtime, perms }, run) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		api: { mutations: { add: true, remove: true, reload: true } },
		...(perms ? { permissions: { mode: "on" } } : {})
	});
	try {
		await run(api);
	} finally {
		await api.slothlet.shutdown();
	}
}

describe.each(configs)("a runtime-written node dies with the folder removed above it (#1528) $name", ({ mode, runtime }) => {
	for (const reload of [null, "d1.d2", "d1"]) {
		for (const perms of [false, true]) {
			it(`answers before the removal and is dead after it (reload ${reload}, perms ${perms})`, async () => {
				await withApi({ mode, runtime, perms }, async (api) => {
					await api.d1.d2.leaf.f();
					// Lazy equals eager once loaded, so the folder written into is loaded first.
					await api.d1.d2.d3.deep();
					api.d1.d2.d3.w3 = written();
					const w3 = api.d1.d2.d3.w3;
					const fn = w3.q;
					if (reload) await api.slothlet.api.reload(reload);
					expect(await heldAnswers(w3, fn)).toEqual({ call: "q", data: 7, taken: "q" });
					await api.slothlet.api.remove("d1");
					expect(await heldAnswers(w3, fn)).toEqual(GONE);
				});
			});
		}
	}
});

describe.each(configs)("a runtime-written node dies with its module, removed by id or by path (#1528) $name", ({ mode, runtime }) => {
	for (const removeAs of ["modm", "m"]) {
		for (const reload of [false, true]) {
			for (const perms of [false, true]) {
				it(`is dead after the removal and after the module is added again (remove ${removeAs}, reload ${reload}, perms ${perms})`, async () => {
					await withApi({ mode, runtime, perms }, async (api) => {
						await api.slothlet.api.add("m", ADD, { id: "modm" });
						await api.m.sub.x();
						api.m.sub.w = written();
						const held = api.m.sub.w;
						const fn = held.q;
						if (reload) await api.slothlet.api.reload("m");
						await api.slothlet.api.remove(removeAs);
						expect(await heldAnswers(held, fn)).toEqual(GONE);
						await api.slothlet.api.add("m", ADD, { id: "modm" });
						await api.m.sub.x();
						api.m.sub.w = written("new");
						expect(await heldAnswers(held, fn)).toEqual(GONE);
						expect(await answered(() => api.m.sub.w.q())).toBe("new");
					});
				});
			}
		}
	}
});

describe.each(configs)("a held write stays dead across a re-add at its path (#1528) $name", ({ mode, runtime }) => {
	for (const after of ["untouched", "touched"]) {
		for (const perms of [false, true]) {
			it(`is dead after the removal and whatever follows it (${after}, perms ${perms})`, async () => {
				await withApi({ mode, runtime, perms }, async (api) => {
					await api.d1.d2.leaf.f();
					await api.d1.d2.d3.deep();
					api.d1.d2.d3.w3 = written();
					const w3 = api.d1.d2.d3.w3;
					const fn = w3.q;
					await api.slothlet.api.reload("d1.d2");
					await api.slothlet.api.remove("d1");
					if (after === "touched") expect(await heldAnswers(w3, fn)).toEqual(GONE);
					await api.slothlet.api.add("d1", path.join(BASE, "d1"));
					await api.d1.d2.d3.deep();
					api.d1.d2.d3.w3 = written("new");
					expect(await answered(() => api.d1.d2.d3.w3.q())).toBe("new");
					expect(await heldAnswers(w3, fn)).toEqual(GONE);
				});
			});
		}
	}
});

describe.each(configs)("an older removal of the node's own path, then its folder's removal (#1528) $name", ({ mode, runtime }) => {
	for (const perms of [false, true]) {
		it(`is dead after the folder's removal (perms ${perms})`, async () => {
			await withApi({ mode, runtime, perms }, async (api) => {
				await api.d1.d2.leaf.f();
				await api.d1.d2.d3.deep();
				api.d1.d2.d3.w3 = written("old");
				await api.slothlet.api.remove("d1.d2.d3.w3");
				api.d1.d2.d3.w3 = written();
				const w3 = api.d1.d2.d3.w3;
				const fn = w3.q;
				await api.slothlet.api.reload("d1.d2");
				await api.slothlet.api.remove("d1");
				expect(await heldAnswers(w3, fn)).toEqual(GONE);
			});
		});
	}
});

describe.each(configs)("a node stored under a removed folder from another place (#625) $name", ({ mode, runtime }) => {
	for (const perms of [false, true]) {
		it(`stays whole when the folder is removed (perms ${perms})`, async () => {
			await withApi({ mode, runtime, perms }, async (api) => {
				await api.d1.d2.leaf.f();
				await api.d1.d2.d3.deep();
				await api.slothlet.api.add("m", ADD, { id: "modm" });
				await api.m.sub.x();
				const sub = api.m.sub;
				api.d1.d2.d3.alias = sub;
				await api.slothlet.api.remove("d1");
				expect(await answered(() => sub.x())).toBe("x");
				expect(await answered(() => api.m.sub.x())).toBe("x");
			});
		});
	}
});
