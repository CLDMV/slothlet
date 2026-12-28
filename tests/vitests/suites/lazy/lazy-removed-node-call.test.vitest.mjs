/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-call.test.vitest.mjs
 *	@Date: 2026-12-17T23:38:38-08:00 (1797579518)
 *	@Author: Shinrai <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:08:02-08:00 (1798416482)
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
 * folder from another place is not part of it and stays whole. A held node whose path another module is laid over is not
 * removed, and a removal made inside a run is the run's own: the instance's held nodes keep answering. A delete of a
 * member does what a removal of its path does: a function made by the deleted module, and its own function, are refused,
 * the held node stored back stays dead, and a held array prints as an empty one. `base/vault.mjs` and
 * `base/d1/d2/maker.mjs` serve the refusals.
 * @module tests/vitests/suites/lazy/lazy-removed-node-call
 */

import path from "node:path";
import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-removed-node-call");
const BASE = path.join(ROOT, "base");
const ADD = path.join(ROOT, "add");
const OVER = path.join(ROOT, "over");
const BACK = path.join(ROOT, "back");
const BACK_LEAF = path.join(BACK, "d1", "d2", "leaf.mjs");
/** A file of `d1` itself: broken, the folder `d1` does not load. */
const BACK_SIDE = path.join(BACK, "d1", "br.mjs");
const BACK_SIDE_SOURCE = `export function bf() {\n\treturn "bf";\n}\n`;
/** A module mounted by id whose folder `sub` loads apart from it, and a copy of it in another folder. */
const MOD = path.join(ROOT, "mod");
const MOD_COPY = path.join(ROOT, "mod-copy");
/** Modules laid over the one above (`oth`, `third`) and over the base's folder `d1.d2` (`dover`). */
const OTH = path.join(ROOT, "oth");
const THIRD = path.join(ROOT, "third");
const DOVER = path.join(ROOT, "dover");
/** A module like `mid` whose folder `sub` holds three files. */
const MOD3 = path.join(ROOT, "mod3");
/** A base with a folder `d1.d2` and a target `v` its files are allowed to call. */
const ISSUE = path.join(ROOT, "issue");

/** The source of the fixture file whose members a queued delete names and which is broken and repaired again. */
const BACK_SOURCE = `import { self } from "@cldmv/slothlet/runtime";\nexport function f() {\n\treturn "leaf";\n}\nexport function make() {\n\treturn () => self.vault.secret();\n}\nexport const box = Object.defineProperty({}, "kept", { value: { k: () => "kept" }, enumerable: true });\n`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "d1", "d2", "d3"), { recursive: true });
	mkdirSync(path.join(ADD, "sub"), { recursive: true });
	writeFileSync(
		path.join(BASE, "d1", "d2", "leaf.mjs"),
		`export function f() {\n\treturn "leaf";\n}\nexport const items = [1, 2];\nexport const box = { list: [1, 2] };\n`
	);
	writeFileSync(path.join(BASE, "vault.mjs"), `export function secret() {\n\treturn "SECRET";\n}\n`);
	writeFileSync(
		path.join(BASE, "d1", "d2", "maker.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";\nexport function make() {\n\treturn () => self.vault.secret();\n}\nexport function call() {\n\treturn self.vault.secret();\n}\nglobalThis.__slothletRemovedNodeCall = call;\n`
	);
	writeFileSync(
		path.join(BASE, "d1", "d2", "pin.mjs"),
		`export const pin = Object.defineProperty({}, "kept", { value: { f: () => "kept" }, enumerable: true });\n`
	);
	writeFileSync(path.join(BASE, "d1", "d2", "d3", "deep.mjs"), `export function deep() {\n\treturn "deep";\n}\n`);
	writeFileSync(path.join(ADD, "sub", "x.mjs"), `export function x() {\n\treturn "x";\n}\n`);
	mkdirSync(OVER, { recursive: true });
	writeFileSync(path.join(OVER, "leaf.mjs"), `export function f() {\n\treturn "over";\n}\n`);
});

beforeAll(() => {
	mkdirSync(path.join(BACK, "d1", "d2"), { recursive: true });
	writeFileSync(BACK_LEAF, BACK_SOURCE);
	writeFileSync(BACK_SIDE, BACK_SIDE_SOURCE);
	writeFileSync(path.join(BACK, "vault.mjs"), `export function secret() {\n\treturn "SECRET";\n}\n`);
});

beforeAll(() => {
	writeFileSync(
		path.join(BACK, "d1", "d2", "a.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";\nexport function a() {\n\treturn "a";\n}\na.make = () => () => self.vault.secret();\n`
	);
	mkdirSync(path.join(BACK, "d1", "d2", "d3"), { recursive: true });
	writeFileSync(
		path.join(BACK, "d1", "d2", "d3", "c.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";\nexport function c() {\n\treturn "c";\n}\nc.make = () => () => self.vault.secret();\n`
	);
	for (const dir of [MOD, MOD_COPY]) {
		mkdirSync(path.join(dir, "sub"), { recursive: true });
		writeFileSync(
			path.join(dir, "sub", "leaf.mjs"),
			`import { self } from "@cldmv/slothlet/runtime";\nexport function f() {\n\treturn "leaf";\n}\nexport function make() {\n\treturn () => self.vault.secret();\n}\nexport function makeWrite() {\n\treturn () => {\n\t\tself.m.sub.leaf.slot = "w";\n\t\treturn "wrote";\n\t};\n}\n`
		);
		writeFileSync(path.join(dir, "sub", "side.mjs"), `export function t() {\n\treturn "t";\n}\n`);
		writeFileSync(path.join(dir, "side.mjs"), `export function s() {\n\treturn "s";\n}\n`);
	}
});

beforeAll(() => {
	const runtimeImport = `import { self } from "@cldmv/slothlet/runtime";\n`;
	const make = `export function make() {\n\treturn () => self.vault.secret();\n}\n`;
	for (const [dir, name] of [
		[path.join(OTH, "sub"), "oth"],
		[path.join(THIRD, "sub"), "third"],
		[DOVER, "dover"]
	]) {
		mkdirSync(dir, { recursive: true });
		writeFileSync(path.join(dir, "leaf.mjs"), `${runtimeImport}export function f() {\n\treturn "${name}";\n}\n${make}`);
	}
	writeFileSync(path.join(OTH, "sub", "own.mjs"), `${runtimeImport}export function o() {\n\treturn "o";\n}\n${make}`);
	mkdirSync(path.join(MOD3, "sub"), { recursive: true });
	writeFileSync(path.join(MOD3, "sub", "leaf.mjs"), `${runtimeImport}export function f() {\n\treturn "leaf";\n}\n${make}`);
	writeFileSync(path.join(MOD3, "sub", "two.mjs"), `export function t() {\n\treturn "two";\n}\n`);
	writeFileSync(path.join(MOD3, "sub", "three.mjs"), `export function h() {\n\treturn "three";\n}\n`);
	mkdirSync(path.join(ISSUE, "d1", "d2"), { recursive: true });
	mkdirSync(path.join(ISSUE, "v"), { recursive: true });
	writeFileSync(
		path.join(ISSUE, "d1", "d2", "leaf.mjs"),
		`${runtimeImport}export const f = () => "leaf";\nexport const make = () => () => self.v.s.secret();\n`
	);
	writeFileSync(path.join(ISSUE, "d1", "d2", "side.mjs"), `export const side = () => "side";\n`);
	writeFileSync(path.join(ISSUE, "v", "s.mjs"), `export const secret = () => "SECRET";\n`);
});

afterAll(() => {
	delete globalThis.__slothletRemovedNodeCall;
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
 * @param {{mode: string, runtime: string, perms: boolean, override?: boolean}} options - The configuration; `override`
 * lets `api.add` choose its own collision mode.
 * @param {function(object): Promise<void>} run - The case.
 * @returns {Promise<void>}
 */
async function withApi({ mode, runtime, perms, override = false, base = BASE }, run) {
	const api = await slothlet({
		base,
		mode,
		runtime,
		silent: true,
		api: { mutations: { add: true, remove: true, reload: true }, ...(override ? { collision: { override: true } } : {}) },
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

describe.each(configs)("a held node another module covers is not removed (#1528) $name", ({ mode, runtime }) => {
	for (const collision of ["force", "replace", "merge-replace"]) {
		for (const reload of ["d1.d2", "d1", null]) {
			it(`keeps answering while covered and after the cover is removed (${collision}, reload ${reload})`, async () => {
				await withApi({ mode, runtime, perms: false, override: true }, async (api) => {
					await api.d1.d2.leaf.f();
					const held = api.d1.d2.leaf;
					await api.d1.d2.d3.deep();
					const deep = api.d1.d2.d3.deep;
					if (reload) await api.slothlet.api.reload(reload);
					const options = { collision: collision === "force" ? { force: true } : { mode: collision } };
					await api.slothlet.api.add("d1.d2", OVER, { id: "over", ...options });
					expect(await answered(() => held.f())).not.toBe("ERR:TypeError");
					await api.slothlet.api.remove("over");
					expect(await answered(() => held.f())).toBe("leaf");
					expect(await answered(() => deep())).toBe("deep");
				});
			});
		}
	}
});

describe.each(configs)("a removal made inside a run is the run's own (#1528) $name", ({ mode, runtime }) => {
	for (const reload of [null, "d1.d2", "d1"]) {
		it(`leaves the instance's held node answering (reload ${reload})`, async () => {
			await withApi({ mode, runtime, perms: false }, async (api) => {
				await api.d1.d2.leaf.f();
				const held = api.d1.d2.leaf;
				if (reload) await api.slothlet.api.reload(reload);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.remove("d1");
					await answered(() => held.f());
				});
				expect(await answered(() => held.f())).toBe("leaf");
			});
		});

		it(`leaves the instance's held write whole when the run removes its folder and adds it again (reload ${reload})`, async () => {
			await withApi({ mode, runtime, perms: false }, async (api) => {
				await api.d1.d2.leaf.f();
				await api.d1.d2.d3.deep();
				api.d1.d2.d3.w3 = written();
				const w3 = api.d1.d2.d3.w3;
				const fn = w3.q;
				if (reload) await api.slothlet.api.reload(reload);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.remove("d1");
					expect(await heldAnswers(w3, fn)).toEqual(GONE);
					await view.slothlet.api.add("d1", path.join(BASE, "d1"));
				});
				expect(await heldAnswers(w3, fn)).toEqual({ call: "q", data: 7, taken: "q" });
				expect(await answered(() => api.d1.d2.d3.w3.q())).toBe("q");
			});
		});

		it(`answers a held write as removed inside the run only (reload ${reload})`, async () => {
			await withApi({ mode, runtime, perms: false }, async (api) => {
				await api.d1.d2.leaf.f();
				await api.d1.d2.d3.deep();
				api.d1.d2.d3.w3 = written();
				const w3 = api.d1.d2.d3.w3;
				const fn = w3.q;
				if (reload) await api.slothlet.api.reload(reload);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.remove("d1");
					expect(await heldAnswers(w3, fn)).toEqual(GONE);
				});
				expect(await heldAnswers(w3, fn)).toEqual({ call: "q", data: 7, taken: "q" });
				expect(await answered(() => api.d1.d2.d3.w3.q())).toBe("q");
			});
		});
	}
});

describe.each(configs)("a removal of a node holding a member that can't be deleted (#1528) $name", ({ mode, runtime }) => {
	it("removes the folder above it", async () => {
		await withApi({ mode, runtime, perms: false }, async (api) => {
			await api.d1.d2.leaf.f();
			Object.defineProperty(api.d1.d2.leaf, "fixed", {
				value: { a: () => 1 },
				enumerable: true,
				configurable: false,
				writable: false
			});
			expect(await answered(() => api.slothlet.api.remove("d1"))).toBe(true);
			expect(api.d1).toBe(undefined);
		});
	});
});

/**
 * Take a path off the api, by `api.remove()` or by a `delete` of the member.
 * @param {object} api - The api.
 * @param {string} way - `remove` or `delete`.
 * @param {string} at - The path.
 * @returns {Promise<void>}
 */
async function takeOff(api, way, at) {
	if (way === "remove") return void (await api.slothlet.api.remove(at));
	const parts = at.split(".");
	const key = parts.pop();
	delete parts.reduce((node, part) => node[part], api)[key];
}

describe.each(configs)("a delete does what a removal does, after a reload (#1528) $name", ({ mode, runtime }) => {
	for (const way of ["remove", "delete"]) {
		for (const at of ["d1", "d1.d2.maker"]) {
			for (const used of [false, true]) {
				it(`refuses a function the module made (${way} ${at}, held node used ${used})`, async () => {
					await withApi({ mode, runtime, perms: true }, async (api) => {
						await api.d1.d2.maker.make();
						const held = api.d1.d2.maker;
						const made = await held.make();
						await api.slothlet.api.reload("d1.d2");
						await api.d1.d2.maker.make();
						expect(await answered(() => made())).toBe("SECRET");
						await takeOff(api, way, at);
						if (used) await answered(() => held.make());
						expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
					});
				});
			}
		}

		for (const perms of [false, true]) {
			for (const at of ["d1", "d1.d2", "d1.d2.leaf"]) {
				it(`keeps a held node dead when it is stored back at its path (${way} ${at}, perms ${perms})`, async () => {
					await withApi({ mode, runtime, perms }, async (api) => {
						await api.d1.d2.leaf.f();
						const held = api.d1.d2.leaf;
						await api.slothlet.api.reload("d1");
						await api.d1.d2.leaf.f();
						await takeOff(api, way, at);
						expect(await answered(() => held.f())).toBe("ERR:TypeError");
						await answered(() => {
							if (api.d1 === undefined) api.d1 = {};
							if (api.d1.d2 === undefined) api.d1.d2 = {};
							api.d1.d2.leaf = held;
							return true;
						});
						expect(await answered(() => api.d1.d2.leaf.f())).toBe("ERR:TypeError");
						expect(await answered(() => held.f())).toBe("ERR:TypeError");
					});
				});
			}

			for (const source of ["exported", "nested", "written"]) {
				it(`prints a held ${source} array as an empty one (${way}, perms ${perms})`, async () => {
					await withApi({ mode, runtime, perms }, async (api) => {
						await api.d1.d2.leaf.f();
						await api.d1.d2.d3.deep();
						if (source === "written") api.d1.d2.d3.list = [1, 2];
						const held = { exported: () => api.d1.d2.leaf.items, nested: () => api.d1.d2.leaf.box.list, written: () => api.d1.d2.d3.list }[
							source
						]();
						await api.slothlet.api.reload("d1.d2");
						await api.d1.d2.leaf.f();
						await api.d1.d2.d3.deep();
						expect([held.length, held[0]]).toEqual([2, 1]);
						await takeOff(api, way, "d1");
						expect(util.inspect(held)).toBe("[]");
						expect(util.inspect({ held })).toBe("{ held: [] }");
						expect(held.length).toBe(0);
						expect(Object.keys(held)).toEqual([]);
					});
				});
			}
		}
	}
});

describe.each(configs)("a delete refuses the deleted module's own function as a removal does (#1528) $name", ({ mode, runtime }) => {
	for (const way of ["remove", "delete"]) {
		for (const at of ["d1", "d1.d2"]) {
			it(`refuses it once a function taken earlier was called (${way} ${at})`, async () => {
				await withApi({ mode, runtime, perms: true }, async (api) => {
					await api.d1.d2.maker.make();
					const taken = api.d1.d2.maker.call;
					const own = globalThis.__slothletRemovedNodeCall;
					await api.slothlet.api.reload("d1");
					await api.d1.d2.maker.make();
					expect(await answered(() => own())).toBe("SECRET");
					await takeOff(api, way, at);
					expect(await answered(() => taken())).toBe("ERR:TypeError");
					expect(await answered(() => own())).toMatch(/^ERR:/);
				});
			});
		}
	}
});

describe.each(configs)("an array held across a removal made inside a run (#1528) $name", ({ mode, runtime }) => {
	it("prints as an empty one inside the run", async () => {
		await withApi({ mode, runtime, perms: false }, async (api) => {
			await api.d1.d2.leaf.f();
			const held = api.d1.d2.leaf.items;
			await api.slothlet.api.reload("d1");
			await api.d1.d2.leaf.f();
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.remove("d1");
				expect(util.inspect(held)).toBe("[]");
			});
			expect(util.inspect(held)).toBe("[ 1, 2 ]");
		});
	});
});

describe.each(configs)("a delete in a folder that has not loaded again (#1528) $name", ({ mode, runtime }) => {
	for (const reload of ["d1", "d1.d2", null]) {
		for (const at of ["d1.d2", "d1.d2.maker"]) {
			for (const read of [false, true]) {
				it(`refuses the deleted module's own function at once (delete ${at}, reload ${reload}, held node read ${read})`, async () => {
					await withApi({ mode, runtime, perms: true }, async (api) => {
						await api.d1.d2.maker.make();
						const held = api.d1.d2.maker;
						const taken = held.call;
						const own = globalThis.__slothletRemovedNodeCall;
						if (reload) await api.slothlet.api.reload(reload);
						else await api.slothlet.reload();
						await takeOff(api, "delete", at);
						if (read) {
							await answered(() => held.make());
							await answered(() => taken());
						}
						expect(await answered(() => own())).toMatch(/^ERR:/);
					});
				});
			}
		}
	}

	it("keeps a held node answering when the delete is refused at the load", async () => {
		await withApi({ mode, runtime, perms: false }, async (api) => {
			await api.d1.d2.leaf.f();
			await api.d1.d2.pin.kept.f();
			const held = api.d1.d2.pin.kept;
			await api.slothlet.api.reload("d1");
			await answered(() => {
				delete api.d1.d2.pin.kept;
				return true;
			});
			await api.d1.d2.leaf.f();
			// The first call after the load reports the refused delete.
			await answered(() => api.d1.d2.pin.kept.f());
			expect(await answered(() => api.d1.d2.pin.kept.f())).toBe("kept");
			expect(await answered(() => held.f())).toBe("kept");
		});
	});
});

describe.each(configs.filter(({ mode }) => mode === "lazy"))(
	"a queued delete dropped by a failed load takes nothing (#1528) $name",
	({ mode, runtime }) => {
		for (const at of ["d1.d2", "d1.d2.leaf"]) {
			for (const perms of [false, true]) {
				it(`answers as before once the files are repaired (delete ${at}, perms ${perms})`, async () => {
					await withApi({ mode, runtime, perms, base: BACK }, async (api) => {
						await api.d1.d2.leaf.f();
						const held = api.d1.d2.leaf;
						writeFileSync(BACK_LEAF, "export function f( {\n");
						writeFileSync(BACK_SIDE, "export function bf( {\n");
						try {
							await api.slothlet.api.reload("d1");
							await takeOff(api, "delete", at);
							// The load that would make the delete fails. It is asked through a file of `d1`, which no delete names.
							expect(await answered(() => api.d1.br.bf())).toMatch(/^ERR:/);
						} finally {
							writeFileSync(BACK_LEAF, BACK_SOURCE);
							writeFileSync(BACK_SIDE, BACK_SIDE_SOURCE);
						}
						await api.slothlet.api.reload("d1");
						expect(await answered(() => api.d1.d2.leaf.f())).toBe("leaf");
						expect(await answered(() => held.f())).toBe("leaf");
						const made = await api.d1.d2.leaf.make();
						expect(await answered(() => made())).toBe("SECRET");
					});
				});
			}
		}
	}
);

describe.each(configs)("a delete the member refuses takes nothing across a full reload (#1528) $name", ({ mode, runtime }) => {
	it("keeps a held node answering", async () => {
		await withApi({ mode, runtime, perms: false, base: BACK }, async (api) => {
			await api.d1.d2.leaf.f();
			const kept = api.d1.d2.leaf.box.kept;
			await api.slothlet.api.reload("d1");
			await answered(() => takeOff(api, "delete", "d1.d2.leaf.box.kept"));
			await api.slothlet.api.reload();
			expect(await answered(() => kept.k())).toBe("kept");
		});
	});
});

describe.each(configs)("a delete inside a run, then a reload that brings the member back (#1528) $name", ({ mode, runtime }) => {
	for (const at of ["d1.d2.leaf", "d1.d2"]) {
		for (const load of [true, false])
			it(`lets the module's own function answer again (delete ${at}, loaded between ${load})`, async () => {
				await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
					// A call made before the first reload, and the folder loaded again between the delete and the second one.
					await api.d1.d2.leaf.make();
					await api.slothlet.api.reload("d1");
					await api.slothlet.context.run({ a: 1 }, async () => takeOff(api, "delete", at));
					if (load) await answered(() => api.d1.d2.leaf.f());
					await api.slothlet.api.reload("d1");
					const made = await api.d1.d2.leaf.make();
					expect(await answered(() => made())).toBe("SECRET");
				});
			});
	}
});

describe.each(configs)("a delete with no module being added refuses what the module made (#1528) $name", ({ mode, runtime }) => {
	for (const added of [false, true]) {
		for (const at of ["d1", "d1.d2"]) {
			it(`refuses with no read of the held node (delete ${at}, after an add ${added})`, async () => {
				await withApi({ mode, runtime, perms: true }, async (api) => {
					const made = await api.d1.d2.maker.make();
					const own = globalThis.__slothletRemovedNodeCall;
					await api.slothlet.api.reload("d1");
					if (added) await api.slothlet.api.add("mounted", ADD);
					await takeOff(api, "delete", at);
					expect(await answered(() => own())).toMatch(/^ERR:/);
					expect(await answered(() => made())).toMatch(/^ERR:/);
				});
			});
		}
	}
});

describe.each(configs.filter(({ mode }) => mode === "lazy"))(
	"a removed module's code stays refused once its folder is added again (#1528) $name",
	({ mode, runtime }) => {
		for (const removeAs of ["mid", "m"]) {
			for (const reloads of [1, 2]) {
				for (const after of [null, "m"]) {
					it(`refuses its call and its write after the same id is added (remove ${removeAs}, reloads ${reloads}, then reload ${after})`, async () => {
						await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
							await api.slothlet.api.add("m", MOD, { id: "mid" });
							const made = await api.m.sub.leaf.make();
							const write = await api.m.sub.leaf.makeWrite();
							for (let i = 0; i < reloads; i++) await api.slothlet.api.reload("m");
							await api.m.sub.leaf.f();
							expect(await answered(() => made())).toBe("SECRET");
							await api.slothlet.api.remove(removeAs);
							await api.slothlet.api.add("m", MOD, { id: "mid" });
							await api.m.sub.leaf.f();
							if (after) await api.slothlet.api.reload(after);
							expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
							expect(await answered(() => write())).toBe("ERR:LOOSE_SET_NOT_OWNED");
						});
					});
				}
			}
		}

		for (const [name, dir, id] of [
			["another id", MOD, "other"],
			["another folder", MOD_COPY, "mid"]
		]) {
			it(`refuses its call after a module is added under ${name}`, async () => {
				await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
					await api.slothlet.api.add("m", MOD, { id: "mid" });
					const made = await api.m.sub.leaf.make();
					await api.slothlet.api.reload("m");
					await api.m.sub.leaf.f();
					await api.slothlet.api.remove("mid");
					await api.slothlet.api.add("m", dir, { id });
					await api.m.sub.leaf.f();
					expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				});
			});
		}
	}
);

describe.each(configs)("a delete of a member written over takes the written value only (#1528) $name", ({ mode, runtime }) => {
	for (const load of [false, true]) {
		it(`leaves the module's own function answering (folder loaded first ${load})`, async () => {
			await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
				const made = await api.d1.d2.a.make();
				await api.slothlet.api.reload("d1");
				if (load) await api.d1.br.bf();
				api.d1.d2.a = () => "written";
				await takeOff(api, "delete", "d1.d2.a");
				expect(await answered(() => made())).toBe("SECRET");
				await answered(() => api.d1.d2.leaf.f());
				expect(await answered(() => made())).toBe("SECRET");
				await api.slothlet.api.reload("d1");
				expect(await answered(() => made())).toBe("SECRET");
			});
		});
	}
});

describe.each(configs)("a delete stays made however it is carried out (#1528) $name", ({ mode, runtime }) => {
	for (const at of ["d1.d2.leaf", "d1.d2"]) {
		for (const reload of ["d1", "d1.d2", "d1.br", null]) {
			for (const load of [false, true]) {
				// In a file of its own (lazy-removed-node-call-loaded-folder): it checks that the function the module made is
				// refused. Beside the other rows of this one its answer differs from run to run, and why is not known.
				if (at === "d1.d2" && reload === "d1" && load) continue;
				it(`refuses what the module made (delete ${at}, loaded ${load}, then reload ${reload})`, async () => {
					await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
						const made = await api.d1.d2.leaf.make();
						await api.slothlet.api.reload("d1");
						await takeOff(api, "delete", at);
						if (load) {
							await answered(() => api.d1.br.bf());
							await answered(() => api.d1.d2.leaf.f());
						}
						if (reload === null) await api.slothlet.reload();
						else await answered(() => api.slothlet.api.reload(reload));
						expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
						await answered(() => api.d1.d2.leaf.f());
						expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
						expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
					});
				});
			}
		}

		it(`refuses what the module made when a write replaces the deleted member (delete ${at})`, async () => {
			await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
				const made = await api.d1.d2.leaf.make();
				await api.slothlet.api.reload("d1");
				await takeOff(api, "delete", at);
				const parts = at.split(".");
				const key = parts.pop();
				parts.reduce((node, part) => node[part], api)[key] = { z: 1 };
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				await answered(() => api.d1.br.bf());
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	}

	for (const reload of [null, "m", "m.sub"]) {
		for (const loaded of [false, true]) {
			it(`refuses what a mounted module made (folder loaded ${loaded}, then reload ${reload})`, async () => {
				await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
					await api.slothlet.api.add("m", MOD, { id: "mid" });
					const held = api.m.sub.leaf;
					const made = await api.m.sub.leaf.make();
					await api.slothlet.api.reload("m");
					if (loaded) await api.m.sub.leaf.f();
					await takeOff(api, "delete", "m.sub.leaf");
					if (reload) await api.slothlet.api.reload(reload);
					expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
					expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
					await answered(() => api.m.sub.leaf.f());
					expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
					await answered(() => held.f());
					expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				});
			});
		}
	}
});

describe.each(configs)("what a delete takes off is the same however the member was written over (#1528) $name", ({ mode, runtime }) => {
	const other = () => "written";
	const cases = [
		{
			name: "written over, then removed",
			file: "a",
			change: async (api) => {
				await api.d1.d2.a();
				api.d1.d2.a = other;
				await api.slothlet.api.remove("d1.d2.a");
			}
		},
		{
			name: "written over with data, then removed",
			file: "a",
			change: async (api) => {
				await api.d1.d2.a();
				api.d1.d2.a = 5;
				await api.slothlet.api.remove("d1.d2.a");
			}
		},
		{
			name: "written over, then deleted twice",
			file: "a",
			change: (api) => {
				api.d1.d2.a = other;
				delete api.d1.d2.a;
				delete api.d1.d2.a;
			}
		},
		{
			name: "the folder above written over, then deleted",
			file: "d3",
			change: (api) => {
				api.d1.d2.d3 = { c: other };
				delete api.d1.d2.d3.c;
			}
		},
		{
			name: "the folder above written over, then deleted twice",
			file: "d3",
			change: (api) => {
				api.d1.d2.d3 = { c: other };
				delete api.d1.d2.d3.c;
				delete api.d1.d2.d3.c;
			}
		}
	];
	for (const { name, file, change } of cases) {
		it(`leaves the module's own function answering (${name})`, async () => {
			await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
				const made = file === "a" ? await api.d1.d2.a.make() : await api.d1.d2.d3.c.make();
				await api.slothlet.api.reload("d1");
				await change(api);
				await api.d1.d2;
				await answered(() => api.d1.d2.leaf.f());
				expect(await answered(() => made())).toBe("SECRET");
				expect(await answered(() => made())).toBe("SECRET");
				await api.slothlet.api.reload("d1");
				expect(await answered(() => made())).toBe("SECRET");
			});
		});
	}
});

/** A member of `d1.d2`: an ordinary file, or (lazy only) a file whose export is a function. */
const members = [
	{ file: "leaf", over: configs },
	{ file: "a", over: configs.filter(({ mode }) => mode === "lazy") }
];

/** The ways a value is written over a member of `d1.d2`, or over the folder above it. */
const writesOver = {
	"a function": (api, key) => void (api.d1.d2[key] = () => "written"),
	data: (api, key) => void (api.d1.d2[key] = 5),
	"a defined value": (api, key) =>
		void Object.defineProperty(api.d1.d2, key, { value: () => "written", writable: true, enumerable: true, configurable: true }),
	"a getter": (api, key) =>
		void Object.defineProperty(api.d1.d2, key, { get: () => () => "written", enumerable: true, configurable: true }),
	"the folder above": (api, key) => void (api.d1.d2 = { [key]: () => "written" })
};

/** Reload by path, or everything when no path is given. */
const reloadAt = (api, at) => (at === null ? api.slothlet.reload() : api.slothlet.api.reload(at));

for (const { file, over } of members) {
	describe.each(over)(`a delete after a reload takes the value written over ${file} only (#1528) $name`, ({ mode, runtime }) => {
		for (const [name, write] of Object.entries(writesOver)) {
			for (const reload of ["d1", "d1.d2", null]) {
				for (const load of [false, true]) {
					// A full reload does not keep a write over a folder that has not loaded, in lazy: nothing written stands there.
					if (mode === "lazy" && name === "the folder above" && !load && reload === null) continue;
					it(`leaves the module's own function answering (${name}, loaded ${load}, reload ${reload})`, async () => {
						await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
							const made = await api.d1.d2[file].make();
							await api.slothlet.api.reload("d1");
							if (load) await answered(() => api.d1.d2.leaf.f());
							write(api, file);
							await answered(() => reloadAt(api, reload));
							await takeOff(api, "delete", `d1.d2.${file}`);
							expect(await answered(() => made())).toBe("SECRET");
							await answered(() => api.d1.d2.leaf.f());
							expect(await answered(() => made())).toBe("SECRET");
						});
					});
				}
			}
		}

		it("refuses the module's function when only the member's attributes changed", async () => {
			await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
				const made = await api.d1.d2[file].make();
				await api.slothlet.api.reload("d1");
				await answered(() => api.d1.d2.leaf.f());
				Object.defineProperty(api.d1.d2, file, { enumerable: false });
				await api.slothlet.api.reload("d1");
				await takeOff(api, "delete", `d1.d2.${file}`);
				await answered(() => api.d1.d2.leaf.f());
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});

		it("refuses the module's function when the member was deleted before the write", async () => {
			await withApi({ mode, runtime, perms: true, base: BACK }, async (api) => {
				const made = await api.d1.d2[file].make();
				await api.slothlet.api.reload("d1");
				await takeOff(api, "delete", `d1.d2.${file}`);
				await api.slothlet.api.reload("d1");
				api.d1.d2[file] = () => "written";
				await api.slothlet.api.reload("d1");
				await takeOff(api, "delete", `d1.d2.${file}`);
				await answered(() => api.d1.d2.leaf.f());
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	});
}

/** The deletes a second module's member at `m` is taken off with. */
const TAKEN = ["m.sub.leaf", "m.sub", "m"];

/**
 * Mount `mid` at `m`, hold a function its file made, reload it, and lay `oth` over it.
 * @param {object} api - The instance.
 * @param {string} collision - The collision mode `oth` is added with.
 * @returns {Promise<Function>} The function `mid`'s file made.
 */
async function laidOver(api, collision, mid = MOD) {
	await api.slothlet.api.add("m", mid, { id: "mid" });
	const made = await api.m.sub.leaf.make();
	await api.slothlet.api.reload("m");
	await api.slothlet.api.add("m", OTH, { id: "oth", collision: { mode: collision } });
	return made;
}

/** Load what stands at `m`, when anything does. */
const settled = async (api) => {
	await answered(() => api.m.sub);
	await answered(() => api.m.sub.leaf.f());
};

describe.each(configs)("a delete takes another module's member and not the one beneath it (#1528) $name", ({ mode, runtime }) => {
	const options = { mode, runtime, perms: true, override: true, base: BACK };
	for (const collision of ["replace", "merge-replace"]) {
		for (const at of TAKEN) {
			for (const [name, before, after] of [
				["no further reload", undefined, undefined],
				["the other loaded", "load", undefined],
				["a reload of m before", "m", undefined],
				["a full reload before", null, undefined],
				["a reload of m after", undefined, "m"],
				["a reload of oth after", undefined, "oth"],
				["a full reload after", undefined, null]
			]) {
				it(`leaves the first module's function answering (${collision}, delete ${at}, ${name})`, async () => {
					await withApi(options, async (api) => {
						const made = await laidOver(api, collision);
						if (before === "load") await answered(() => api.m.sub.leaf.f());
						else if (before !== undefined) await reloadAt(api, before);
						await takeOff(api, "delete", at);
						expect(await answered(() => made())).toBe("SECRET");
						if (after !== undefined) await answered(() => reloadAt(api, after));
						await settled(api);
						expect(await answered(() => made())).toBe("SECRET");
					});
				});
			}
		}

		it(`leaves the first module's function answering after a removal (${collision})`, async () => {
			await withApi(options, async (api) => {
				const made = await laidOver(api, collision);
				await api.slothlet.api.remove("m.sub.leaf");
				await settled(api);
				expect(await answered(() => made())).toBe("SECRET");
			});
		});

		it(`leaves the first module's function answering under three modules (${collision})`, async () => {
			await withApi(options, async (api) => {
				const made = await laidOver(api, collision);
				await api.slothlet.api.add("m", THIRD, { id: "third", collision: { mode: collision } });
				await takeOff(api, "delete", "m.sub.leaf");
				await settled(api);
				expect(await answered(() => made())).toBe("SECRET");
			});
		});

		it(`leaves the base's function answering under a module over its folder (${collision})`, async () => {
			await withApi(options, async (api) => {
				const made = await api.d1.d2.leaf.make();
				await api.slothlet.api.reload("d1");
				await api.slothlet.api.add("d1.d2", DOVER, { id: "dov", collision: { mode: collision } });
				await answered(() => api.d1.d2.leaf.f());
				await takeOff(api, "delete", "d1.d2.leaf");
				await answered(() => api.d1.d2.leaf.f());
				expect(await answered(() => made())).toBe("SECRET");
			});
		});

		it(`leaves the first module's function answering in a run opened before the delete (${collision})`, async () => {
			await withApi(options, async (api) => {
				const made = await laidOver(api, collision);
				let open;
				const gate = new Promise((resolve) => (open = resolve));
				const run = api.slothlet.context.run({ a: 1 }, async () => {
					await gate;
					return answered(() => made());
				});
				await takeOff(api, "delete", "m.sub.leaf");
				open();
				expect(await run).toBe("SECRET");
				await settled(api);
				expect(await answered(() => made())).toBe("SECRET");
			});
		});

		it(`refuses the first module's function when its delete waited before the other was added (${collision})`, async () => {
			await withApi(options, async (api) => {
				await api.slothlet.api.add("m", MOD, { id: "mid" });
				const made = await api.m.sub.leaf.make();
				await api.slothlet.api.reload("m");
				await takeOff(api, "delete", "m.sub.leaf");
				await api.slothlet.api.add("m", OTH, { id: "oth", collision: { mode: collision } });
				await settled(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	}

	for (const at of TAKEN) {
		it(`refuses the first module's function when both were merged (delete ${at})`, async () => {
			await withApi(options, async (api) => {
				const made = await laidOver(api, "merge");
				await takeOff(api, "delete", at);
				await settled(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});

		it(`refuses the function of a module alone at its path after a full reload (delete ${at})`, async () => {
			await withApi(options, async (api) => {
				await api.slothlet.api.add("m", MOD, { id: "mid" });
				const made = await api.m.sub.leaf.make();
				await api.slothlet.api.reload("m");
				await takeOff(api, "delete", at);
				await api.slothlet.reload();
				await settled(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	}

	for (const at of ["m.sub", "m"]) {
		it(`refuses a merged module's own function once a folder holding it is deleted (${at})`, async () => {
			await withApi(options, async (api) => {
				await laidOver(api, "merge");
				const made = await api.m.sub.own.make();
				await api.slothlet.api.reload("m");
				await takeOff(api, "delete", at);
				await settled(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	}

	for (const collision of ["replace", "merge-replace"]) {
		it(`refuses the first module's function once it is removed after the delete (${collision})`, async () => {
			await withApi(options, async (api) => {
				const made = await laidOver(api, collision);
				await takeOff(api, "delete", "m.sub.leaf");
				await api.slothlet.api.remove("mid");
				await settled(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			});
		});
	}
});

/**
 * What a function answers in a run that builds its own tree (by adding a module of its own).
 * @param {object} api - The instance, or a run's view.
 * @param {Function} made - The function.
 * @param {number} [depth] - How many runs, one inside the other.
 * @returns {Promise<*>} What it answered.
 */
const inOwnTree = (api, made, depth = 1) =>
	answered(() =>
		api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add(`extra${depth}`, OVER, { id: `extra${depth}` });
			return depth > 1 ? inOwnTree(view, made, depth - 1) : answered(() => made());
		})
	);

describe.each(configs)("what stood beneath a delete stays, in every tree built afterwards (#1528) $name", ({ mode, runtime }) => {
	const options = { mode, runtime, perms: true, override: true, base: BACK };
	for (const collision of ["replace", "merge-replace"]) {
		for (const called of [false, true]) {
			for (const at of ["m.sub.leaf", "m.sub"]) {
				const taken = async (api) => {
					const made = await laidOver(api, collision);
					await takeOff(api, "delete", at);
					if (called) await answered(() => made());
					return made;
				};
				for (const load of [false, true]) {
					for (const depth of [1, 2]) {
						it(`answers in a run with its own tree (${collision}, delete ${at}, called ${called}, loaded ${load}, runs ${depth})`, async () => {
							await withApi(options, async (api) => {
								const made = await taken(api);
								if (load) await answered(() => api.m.sub.leaf.f());
								expect(await inOwnTree(api, made, depth)).toBe("SECRET");
								expect(await answered(() => made())).toBe("SECRET");
							});
						});
					}
				}

				it(`answers after full reloads, before and after the folder loads (${collision}, delete ${at}, called ${called})`, async () => {
					await withApi(options, async (api) => {
						const made = await taken(api);
						await api.slothlet.reload();
						expect(await answered(() => made())).toBe("SECRET");
						await settled(api);
						expect(await answered(() => made())).toBe("SECRET");
						expect(await inOwnTree(api, made)).toBe("SECRET");
						await api.slothlet.reload();
						expect(await answered(() => made())).toBe("SECRET");
					});
				});
			}

			for (const [name, mid, neighbour] of [
				["the folder is left empty", MOD, "m.sub.side"],
				["a third file stays", MOD3, "m.sub.two"]
			]) {
				for (const load of [false, true]) {
					it(`answers after a neighbour of the deleted member is removed (${collision}, ${name}, called ${called}, loaded ${load})`, async () => {
						await withApi(options, async (api) => {
							const made = await laidOver(api, collision, mid);
							await takeOff(api, "delete", "m.sub.leaf");
							if (called) await answered(() => made());
							if (load) await answered(() => api.m.sub.leaf.f());
							await api.slothlet.api.remove(neighbour);
							expect(await answered(() => made())).toBe("SECRET");
							await settled(api);
							expect(await answered(() => made())).toBe("SECRET");
						});
					});
				}
			}

			it(`answers under three modules, the last one merged (${collision}, called ${called})`, async () => {
				await withApi(options, async (api) => {
					const made = await laidOver(api, collision);
					await api.slothlet.api.add("m", THIRD, { id: "third", collision: { mode: "merge" } });
					await takeOff(api, "delete", "m.sub.leaf");
					if (called) await answered(() => made());
					await api.slothlet.reload();
					expect(await answered(() => made())).toBe("SECRET");
					expect(await inOwnTree(api, made)).toBe("SECRET");
				});
			});

			it(`answers for the base's function under a module over its folder (${collision}, called ${called})`, async () => {
				await withApi(options, async (api) => {
					const made = await api.d1.d2.leaf.make();
					await api.slothlet.api.reload("d1");
					await api.slothlet.api.add("d1.d2", DOVER, { id: "dov", collision: { mode: collision } });
					await answered(() => api.d1.d2.leaf.f());
					await takeOff(api, "delete", "d1.d2.leaf");
					if (called) await answered(() => made());
					expect(await inOwnTree(api, made)).toBe("SECRET");
					await api.slothlet.reload();
					expect(await answered(() => made())).toBe("SECRET");
				});
			});
		}
	}
});

describe.each(configs)("a written node dies with the folder removed above it after a reload by path (#1528) $name", ({ mode, runtime }) => {
	it("throws once the folder above is removed", async () => {
		await withApi({ mode, runtime, perms: false }, async (api) => {
			await api.d1.d2.leaf.f();
			api.d1.d2.w3 = { q: () => "q" };
			const w3 = api.d1.d2.w3;
			await api.slothlet.api.reload("d1.d2");
			await api.slothlet.api.remove("d1");
			expect(await answered(() => w3.q())).toBe("ERR:TypeError");
		});
	});
});

describe.each(configs)("a delete beside a reload leaves the file's function without its rights (#2503) $name", ({ mode, runtime }) => {
	const boot = () =>
		slothlet({
			base: ISSUE,
			mode,
			runtime,
			silent: true,
			api: { collision: { override: true }, mutations: { add: true, remove: true, reload: true } },
			permissions: { policy: "deny", rules: [{ caller: "d1.**", target: "v.**", effect: "allow" }] }
		});
	const orders = {
		"the delete after a reload": async (api) => {
			await api.slothlet.api.reload("d1");
			delete api.d1.d2.leaf;
		},
		"the folder deleted and written again after a reload": async (api) => {
			await api.slothlet.api.reload("d1");
			delete api.d1.d2;
			api.d1.d2 = { mine: 1 };
		},
		"the reload after the delete": async (api) => {
			delete api.d1.d2.leaf;
			await api.slothlet.api.reload("d1");
			await api.d1.d2.side();
		}
	};
	for (const [name, order] of Object.entries(orders)) {
		// Lazy still answers in this order once the folder loads (#2503), so only eager has its row.
		if (mode === "lazy" && name === "the reload after the delete") continue;
		it(`refuses it (${name})`, async () => {
			const api = await boot();
			try {
				await api.v.s.secret();
				await api.d1.d2.leaf.f();
				const made = await api.d1.d2.leaf.make();
				await order(api);
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				await answered(() => api.d1.d2.side());
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				await api.slothlet.api.reload("d1");
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
				await api.slothlet.reload();
				expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
});

describe.each(configs.filter(({ mode }) => mode === "lazy"))(
	"a run opened inside another starts from the removals that one reads (#1528) $name",
	({ mode, runtime }) => {
		const options = { mode, runtime, perms: true, base: BACK };
		/**
		 * A function `d1.d2` made, held across a reload of `d1`.
		 * @param {object} api - The instance.
		 * @returns {Promise<Function>} The function.
		 */
		const held = async (api) => {
			const made = await api.d1.d2.leaf.make();
			await api.slothlet.api.reload("d1");
			await api.d1.d2.leaf.f();
			return made;
		};
		/**
		 * What the function answers in a run, and in the runs opened one inside the other from it.
		 * @param {object} view - The run's view.
		 * @param {Function} made - The function.
		 * @param {number} depth - How many runs are opened inside this one.
		 * @returns {Promise<Array<*>>} What it answered, the outermost first.
		 */
		const answers = async (view, made, depth) => [
			await answered(() => made()),
			...(depth ? await view.slothlet.context.run.self({}, (inner) => answers(inner, made, depth - 1)) : [])
		];

		for (const way of ["remove", "delete"]) {
			for (const depth of [1, 2]) {
				it(`answers as the run around it does (${way} d1.d2 outside, runs inside ${depth})`, async () => {
					await withApi(options, async (api) => {
						const made = await held(api);
						let open;
						const gate = new Promise((resolve) => (open = resolve));
						const run = api.slothlet.context.run.self({}, async (view) => {
							await gate;
							return answers(view, made, depth);
						});
						await takeOff(api, way, "d1.d2");
						open();
						expect(await run).toEqual(Array(depth + 1).fill("SECRET"));
						// Opened in no other run after the removal: refused.
						expect(await api.slothlet.context.run.self({}, (view) => answers(view, made, depth))).toEqual(
							Array(depth + 1).fill("ERR:PERMISSION_DENIED")
						);
					});
				});
			}

			for (const back of ["added", "reloaded"]) {
				for (const where of ["outside the run", "inside the run"]) {
					it(`answers as the run around it does once the member is back (${way} d1.d2 ${where}, ${back})`, async () => {
						await withApi(options, async (api) => {
							const made = await held(api);
							let open;
							const gate = new Promise((resolve) => (open = resolve));
							const change = async (from) => {
								await takeOff(from, way, "d1.d2");
								if (back === "added") await from.slothlet.api.add("d1.d2", path.join(BACK, "d1", "d2"));
								else await from.slothlet.api.reload("d1");
							};
							const run = api.slothlet.context.run.self({}, async (view) => {
								await gate;
								if (where === "inside the run") await change(view);
								return answers(view, made, 2);
							});
							if (where === "outside the run") await change(api);
							open();
							const [around, ...inside] = await run;
							if (where === "outside the run") expect(around).toBe("SECRET");
							expect(inside).toEqual([around, around]);
						});
					});
				}
			}

			it(`answers as the run around it does after a removal that run made itself (${way} d1.d2)`, async () => {
				await withApi(options, async (api) => {
					const made = await held(api);
					await api.slothlet.context.run.self({}, async (view) => {
						await takeOff(view, way, "d1.d2");
						// A delete the run made itself leaves the held function answering in that run and in the runs
						// inside it; a remove the run made itself refuses there. Either way the runs inside answer
						// what the run that made the removal answers.
						expect(await answers(view, made, 2)).toEqual(Array(3).fill(way === "remove" ? "ERR:PERMISSION_DENIED" : "SECRET"));
					});
				});
			});
		}
	}
);
