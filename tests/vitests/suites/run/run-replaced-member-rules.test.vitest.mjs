/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-replaced-member-rules.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run reads a member the instance replaced after the run started, and the path beneath it, as the rules say.
 * @description
 * A run reads the instance as it was when it started. A member the host replaces after that is read as it was, and the
 * rules of the member's path apply to what the run reads there as they did before the replace: what the reader could not
 * read at the run's start it still cannot read, and what it could read it reads as it was.
 *
 * Plain JS is the reference for the values: a run that started before the replace reads the old object. Each row reads
 * the same members before and after the replace, in the same run, and expects the same answers.
 *
 * Fixture (written at run time): `data/data.mjs`, `obj` (with `deep.deeper`, `deep.open` and `other`) and `fresh()`;
 * `user/user.mjs`, `read()` (reads the members several ways, each answer kept or its refusal).
 * @module tests/vitests/suites/run/run-replaced-member-rules
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-replaced-member-rules");

/**
 * Write the fixture into a folder of its own: the module's objects are shared by every instance that loads the same
 * file, so each load gets files of its own and no row sees what another changed.
 * @param {number} id - The load's number.
 * @returns {string} The folder.
 */
function writeFixture(id) {
	const BASE = path.join(ROOT, `api-${id}`);
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "user"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const obj = { deep: { deeper: { q: 1, r: { s: 2 } }, open: { a: 1 } }, other: { z: 1 } };",
			"export function fresh() {",
			"\treturn { deep: { deeper: { q: 9, r: { s: 8 } }, open: { a: 2 } }, other: { z: 2 } };",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const attempt = (fn) => {",
			"\ttry {",
			"\t\treturn fn();",
			"\t} catch (error) {",
			"\t\treturn `refused:${error.code ?? error.name}`;",
			"\t}",
			"};",
			"export function read() {",
			"\treturn {",
			"\t\tmember: attempt(() => self.data.obj.deep.deeper.q),",
			"\t\tbelow: attempt(() => self.data.obj.deep.deeper.r.s),",
			"\t\tkeys: attempt(() => Object.keys(self.data.obj.deep.deeper)),",
			'\t\tdescriptor: attempt(() => Object.getOwnPropertyDescriptor(self.data.obj.deep.deeper, "q")?.value),',
			"\t\tjson: attempt(() => JSON.stringify(self.data.obj.deep)),",
			"\t\tspread: attempt(() => ({ ...self.data.obj.deep.deeper })),",
			"\t\topen: attempt(() => self.data.obj.deep.open.a)",
			"\t};",
			"}"
		].join("\n") + "\n"
	);
	return BASE;
}

let loads = 0;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The permission settings a row runs under.
 * @type {Record<string, object|undefined>}
 */
const RULES = {
	"a deny on the path": {
		policy: "allow",
		rules: [{ caller: "user.**", target: "data.obj.deep.deeper.**", effect: "deny" }]
	},
	"an allow on the path": {
		policy: "deny",
		rules: [
			{ caller: "user.**", target: "data.**", effect: "allow" },
			{ caller: "**", target: "user.**", effect: "allow" }
		]
	},
	"the permission system off": undefined
};

/**
 * What the host replaces, and how.
 * @type {Record<string, function(object): void>}
 */
const REPLACES = {
	"the parent": (api) => {
		api.data.obj.deep = api.data.fresh().deep;
	},
	"the grandparent": (api) => {
		api.data.obj = api.data.fresh();
	},
	"the root member": (api) => {
		api.data = { obj: api.data.fresh(), fresh: api.data.fresh };
	}
};

/**
 * Open a run that holds until released, and read in it before and after `change` runs on the host.
 * @param {object} api - The api.
 * @param {object} options - The run's options.
 * @param {function(): void} change - The host's change, made outside the run.
 * @param {function(object): Promise<*>} [inner] - A read made in a run opened inside the first, before the change.
 * @returns {Promise<{before: object, after: object, nested: *}>} The answers.
 */
async function readAcross(api, options, change, inner) {
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	let started;
	const open = new Promise((resolve) => {
		started = resolve;
	});
	const run = api.slothlet.context.run(options, async () => {
		const before = await api.user.read();
		const nested = inner === undefined ? null : await inner(api);
		started();
		await gate;
		const after = await api.user.read();
		return { before, after, nested };
	});
	await open;
	try {
		change();
	} catch (error) {
		release();
		await run.catch(() => {});
		throw error;
	}
	release();
	return run;
}

describe.each(CONFIGS)("a run reads a replaced member's deeper path as its rules say ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(RULES))("with %s", (_label, permissions) => {
		/**
		 * Load the fixture under this row's settings.
		 * @returns {Promise<object>} The api.
		 */
		const load = async () => {
			const api = await slothlet({
				base: writeFixture(loads++),
				silent: true,
				mode,
				runtime,
				...(permissions === undefined ? {} : { permissions })
			});
			await api.user;
			await api.data;
			return api;
		};

		describe.each(Object.entries(REPLACES))("the host replacing %s", (_what, replace) => {
			it("answers every way of reading as it did before the replace", async () => {
				const api = await load();
				try {
					const { before, after } = await readAcross(api, {}, () => replace(api));
					expect(after).toEqual(before);
					if (permissions === RULES["a deny on the path"]) {
						expect(before.member).toMatch(/^refused:/);
						expect(before.below).toMatch(/^refused:/);
						expect(after.member).toMatch(/^refused:/);
						expect(after.below).toMatch(/^refused:/);
						expect(after.descriptor).toBeUndefined();
						expect(after.keys).toEqual([]);
						expect(after.json).not.toContain('"q"');
						expect(after.json).not.toContain('"s"');
						expect(JSON.stringify(after.spread)).not.toContain('"q"');
						expect(JSON.stringify(after.spread)).not.toContain('"s"');
					} else {
						expect(after.member).toBe(1);
						expect(after.below).toBe(2);
						expect(after.open).toBe(1);
					}
				} finally {
					await api.shutdown();
				}
			});

			it("answers the same in a run opened inside it before the replace", async () => {
				const api = await load();
				try {
					const innerRead = (host) => host.slothlet.context.run({}, async () => host.user.read());
					const { before, after, nested } = await readAcross(api, {}, () => replace(api), innerRead);
					expect(after).toEqual(before);
					expect(nested).toEqual(before);
				} finally {
					await api.shutdown();
				}
			});
		});

		it.each(Object.entries(REPLACES))("answers the same under partial isolation, the host replacing %s", async (_what, replace) => {
			const api = await load();
			try {
				const { before, after } = await readAcross(api, { isolation: "partial" }, () => replace(api));
				expect(after).toEqual(before);
			} finally {
				await api.shutdown();
			}
		});
	});
});

/**
 * Write the second fixture (members of every shape, the owner's own writer, the reader and the writers) into a folder of
 * its own.
 * @param {number} id - The load's number.
 * @returns {string} The folder.
 */
function writeFixtureShapes(id) {
	const BASE = path.join(ROOT, `shapes-${id}`);
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "user"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"class C {",
			"\t#v;",
			"\tconstructor(v) {",
			"\t\tthis.#v = v;",
			"\t\tthis.v = v;",
			"\t}",
			"\tm() {",
			'\t\treturn "m" + this.#v;',
			"\t}",
			"}",
			"const mk = (n) => ({",
			"\tdeep: {",
			"\t\tdeeper: { q: n, r: { s: n + 1 } },",
			"\t\topen: { a: n, b: { c: n } },",
			"\t\tlist: [{ x: n }, { x: n + 1 }],",
			"\t\tplain: [1, 2],",
			"\t\tfn() {",
			'\t\t\treturn "f" + n;',
			"\t\t},",
			"\t\tinst: new C(n),",
			'\t\tmap: new Map([["k", n]]),',
			"\t\tset: new Set([n])",
			"\t},",
			"\tother: { z: n }",
			"});",
			"export const obj = mk(1);",
			"const orig = obj;",
			"export function fresh() {",
			"\treturn mk(9);",
			"}",
			"export function origOpenA() {",
			"\treturn orig.deep.open.a;",
			"}",
			"export function origMapK() {",
			'\treturn orig.deep.map.get("k");',
			"}",
			"export function origNw() {",
			"\treturn orig.deep.open.nw;",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "data", "own.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const t = (fn) => {",
			"\ttry {",
			"\t\tconst v = fn();",
			'\t\treturn v === undefined ? "<undef>" : v;',
			"\t} catch (e) {",
			'\t\treturn "refused:" + (e.code ?? e.name);',
			"\t}",
			"};",
			"export function wr(v) {",
			"\treturn {",
			'\t\tm: t(() => (self.data.obj.deep.map.set("k", v), "ok")),',
			'\t\ta: t(() => ((self.data.obj.deep.open.a = v), "ok")),',
			'\t\tn: t(() => ((self.data.obj.deep.open.nw = v), "ok"))',
			"\t};",
			"}",
			"export function rd() {",
			'\treturn { a: t(() => self.data.obj.deep.open.a), nw: t(() => self.data.obj.deep.open.nw), m: t(() => self.data.obj.deep.map.get("k")) };',
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const t = (fn) => {",
			"\ttry {",
			"\t\tconst v = fn();",
			'\t\treturn v === undefined ? "<undef>" : v;',
			"\t} catch (e) {",
			'\t\treturn "refused:" + (e.code ?? e.name);',
			"\t}",
			"};",
			"const d = (o, k) => {",
			"\tconst x = Object.getOwnPropertyDescriptor(o, k);",
			'\treturn x === undefined ? "<undef>" : { v: "value" in x ? (typeof x.value === "object" ? "obj" : x.value) : "acc", e: x.enumerable, w: x.writable, c: x.configurable };',
			"};",
			"const names = (o) => {",
			"\tconst k = [];",
			"\tfor (const x in o) k.push(x);",
			"\treturn k;",
			"};",
			"const D = () => self.data.obj.deep;",
			"let saved = null;",
			"export function read() {",
			"\tif (saved === null) saved = { fn: t(() => D().fn), open: t(() => D().open), deep: t(() => D()) };",
			"\treturn {",
			"\t\tq: t(() => D().deeper.q),",
			"\t\ts: t(() => D().deeper.r.s),",
			'\t\tinDeeper: t(() => "deeper" in D()),',
			'\t\tinQ: t(() => "q" in D().deeper),',
			"\t\tkeysDeep: t(() => Object.keys(D())),",
			"\t\townDeep: t(() => Reflect.ownKeys(D()).map(String)),",
			"\t\tkeysDeeper: t(() => Object.keys(D().deeper)),",
			"\t\townDeeper: t(() => Reflect.ownKeys(D().deeper).map(String)),",
			'\t\tdescDeeper: t(() => d(D(), "deeper")),',
			'\t\tdescQ: t(() => d(D().deeper, "q")),',
			'\t\tdescOpen: t(() => d(D(), "open")),',
			'\t\tdescA: t(() => d(D().open, "a")),',
			"\t\tjson: t(() => JSON.stringify(D())),",
			"\t\tspread: t(() => Object.keys({ ...D() })),",
			"\t\tspreadDeeper: t(() => JSON.stringify({ ...D().deeper })),",
			"\t\tforin: t(() => names(D())),",
			"\t\tforinDeeper: t(() => names(D().deeper)),",
			"\t\ta: t(() => D().open.a),",
			"\t\tc: t(() => D().open.b.c),",
			"\t\tz: t(() => self.data.obj.other.z),",
			"\t\tlist0: t(() => D().list[0].x),",
			"\t\tlistLen: t(() => D().list.length),",
			"\t\tisArr: t(() => Array.isArray(D().list)),",
			"\t\tplain: t(() => JSON.stringify(D().plain)),",
			"\t\tplainIsArr: t(() => Array.isArray(D().plain)),",
			"\t\tlistKeys: t(() => Object.keys(D().list)),",
			"\t\tfn: t(() => D().fn()),",
			"\t\tfnSame: t(() => D().fn === saved.fn),",
			"\t\topenSame: t(() => D().open === saved.open),",
			"\t\tdeepSame: t(() => D() === saved.deep),",
			"\t\tstable: t(() => D() === D() && D().open === D().open),",
			"\t\tinst: t(() => D().inst.m()),",
			"\t\tinstV: t(() => D().inst.v),",
			'\t\tmapK: t(() => D().map.get("k")),',
			"\t\tmapSize: t(() => D().map.size),",
			"\t\tsetHas: t(() => D().set.has(1) || D().set.has(9)),",
			"\t\tproto: t(() => Object.getPrototypeOf(D()) === Object.prototype)",
			"\t};",
			"}",
			"export function readMissing() {",
			"\treturn { missing: t(() => D().open.zzz), refused: t(() => D().deeper.q) };",
			"}",
			'export const writeA = (v) => t(() => ((self.data.obj.deep.open.a = v), "ok"));',
			'export const writeQ = (v) => t(() => ((self.data.obj.deep.deeper.q = v), "ok"));',
			'export const writeNew = (v) => t(() => ((self.data.obj.deep.open.nw = v), "ok"));',
			'export const mapSet = (v) => t(() => (self.data.obj.deep.map.set("k", v), "ok"));',
			"export function readW() {",
			"\treturn {",
			"\t\ta: t(() => self.data.obj.deep.open.a),",
			"\t\tq: t(() => self.data.obj.deep.deeper.q),",
			"\t\tnw: t(() => self.data.obj.deep.open.nw),",
			'\t\tm: t(() => self.data.obj.deep.map.get("k"))',
			"\t};",
			"}"
		].join("\n") + "\n"
	);
	return BASE;
}

/**
 * The permission settings the shape rows run under.
 * @type {Record<string, object>}
 */
const SHAPE_RULES = {
	"a deny on deeper, list and map": {
		policy: "allow",
		rules: [
			{ caller: "user.**", target: "data.obj.deep.deeper.**", effect: "deny" },
			{ caller: "user.**", target: "data.obj.deep.list.**", effect: "deny" },
			{ caller: "user.**", target: "data.obj.deep.map.**", effect: "deny" }
		]
	},
	"a deny policy and an allow on data": {
		policy: "deny",
		rules: [
			{ caller: "user.**", target: "data.**", effect: "allow" },
			{ caller: "**", target: "user.**", effect: "allow" }
		]
	}
};

/**
 * The host's replaces, at the three depths.
 * @type {Record<string, function(object): void>}
 */
const SHAPE_REPLACES = {
	parent: (api) => {
		api.data.obj.deep = api.data.fresh().deep;
	},
	grand: (api) => {
		api.data.obj = api.data.fresh();
	},
	root: (api) => {
		api.data = {
			obj: api.data.fresh(),
			fresh: api.data.fresh,
			origOpenA: api.data.origOpenA,
			origMapK: api.data.origMapK,
			origNw: api.data.origNw,
			own: api.data.own
		};
	}
};

/**
 * Load the second fixture under settings.
 * @param {string} mode - Load mode.
 * @param {string} runtime - Runtime.
 * @param {object|undefined} permissions - The permissions.
 * @returns {Promise<object>} The api.
 */
async function loadShapes(mode, runtime, permissions) {
	const api = await slothlet({
		base: writeFixtureShapes(loads++),
		silent: true,
		mode,
		runtime,
		...(permissions === undefined ? {} : { permissions })
	});
	await api.user;
	await api.data;
	return api;
}

/**
 * Open a run that holds until released: `pre` runs in it, then the host's `change`, then `post` in the same run.
 * @param {object} api - The api.
 * @param {object} options - The run's options.
 * @param {function(): void} change - The host's change.
 * @param {function(): Promise<*>} pre - The run's work before the change.
 * @param {function(): Promise<*>} post - The run's work after the change.
 * @returns {Promise<{before: *, after: *}>} What each returned.
 */
async function across(api, options, change, pre, post) {
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	let started;
	const open = new Promise((resolve) => {
		started = resolve;
	});
	const run = api.slothlet.context.run(options, async () => {
		const before = await pre();
		started();
		await gate;
		return { before, after: await post() };
	});
	await open;
	try {
		change();
	} catch (error) {
		release();
		await run.catch(() => {});
		throw error;
	}
	release();
	return run;
}

const SHAPE_CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" }
];

describe.each(SHAPE_CONFIGS)("#1465 a run's view of replaced content ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(SHAPE_RULES))("with %s", (ruleLabel, permissions) => {
		const denies = ruleLabel.startsWith("a deny on");

		describe.each(Object.keys(SHAPE_REPLACES))("the host replacing the %s", (where) => {
			const replace = SHAPE_REPLACES[where];

			describe.each([
				["no options", {}],
				["partial isolation", { isolation: "partial" }],
				["full isolation", { isolation: "full" }]
			])("a run with %s that wrote nothing", (_optLabel, options) => {
				it("answers every read the way it did before, arrays stay arrays, and identity holds", async () => {
					const api = await loadShapes(mode, runtime, permissions);
					try {
						const { before, after } = await across(
							api,
							options,
							() => replace(api),
							() => api.user.read(),
							() => api.user.read()
						);
						expect(after).toEqual(before);
						// Plain JS: the arrays are arrays, the identities are those the run held, the instance answers.
						expect(after.plainIsArr).toBe(true);
						expect(after.plain).toBe("[1,2]");
						expect(after.fnSame).toBe(true);
						expect(after.openSame).toBe(true);
						expect(after.deepSame).toBe(true);
						expect(after.stable).toBe(true);
						expect(after.fn).toBe("f1");
						expect(after.a).toBe(1);
						expect(after.c).toBe(1);
						expect(after.z).toBe(1);
						if (denies) {
							// What the rules refused at the start stays refused and stays out of every listing.
							expect(after.q).toMatch(/^refused:/);
							expect(after.s).toMatch(/^refused:/);
							expect(after.listKeys).toMatch(/^refused:/);
							expect(after.descQ).toBe("<undef>");
							expect(after.keysDeeper).toEqual([]);
							expect(after.forinDeeper).toEqual([]);
							expect(after.keysDeep).not.toContain("deeper");
							expect(after.keysDeep).not.toContain("list");
							expect(after.keysDeep).not.toContain("map");
							expect(after.json).not.toContain('"deeper"');
							expect(after.json).not.toContain('"list"');
							expect(JSON.parse(after.json).open).toEqual({ a: 1, b: { c: 1 } });
							expect(after.isArr).toBe(true);
						} else {
							expect(after.q).toBe(1);
							expect(after.s).toBe(2);
							expect(after.isArr).toBe(true);
							expect(after.listLen).toBe(2);
							expect(after.list0).toBe(1);
							expect(after.listKeys).toEqual(["0", "1"]);
							expect(after.inst).toBe("m1");
							expect(after.instV).toBe(1);
							expect(after.mapK).toBe(1);
							expect(after.mapSize).toBe(1);
							expect(after.setHas).toBe(true);
							expect(after.proto).toBe(true);
							expect(after.json).toBe(JSON.stringify(JSON.parse(after.json)));
							expect(JSON.parse(after.json).list).toEqual([{ x: 1 }, { x: 2 }]);
						}
					} finally {
						await api.shutdown();
					}
				});
			});

			it("a run that wrote under the path keeps its write and reads the other members as before", async () => {
				const api = await loadShapes(mode, runtime, permissions);
				try {
					const { before, after } = await across(
						api,
						{},
						() => replace(api),
						async () => {
							const wrote = await api.user.writeA(5);
							return { wrote, ...(await api.user.read()) };
						},
						async () => ({ wrote: "same", ...(await api.user.read()) })
					);
					expect(before.wrote).toBe("ok");
					expect(after.a).toBe(5);
					const { wrote: ___b, ...rest } = before;
					const { wrote: ___a, ...restAfter } = after;
					expect(restAfter).toEqual(rest);
					expect(after.openSame).toBe(true);
					if (denies) {
						expect(after.q).toMatch(/^refused:/);
						expect(after.descQ).toBe("<undef>");
						expect(after.keysDeeper).toEqual([]);
						expect(after.json).not.toContain('"deeper"');
					} else {
						expect(after.q).toBe(1);
						expect(after.inst).toBe("m1");
					}
				} finally {
					await api.shutdown();
				}
			});

			it("a run whose only write was refused, and one that read a missing member, answer as before", async () => {
				const api = await loadShapes(mode, runtime, permissions);
				try {
					const refusedWrite = await across(
						api,
						{ isolation: "full" },
						() => replace(api),
						async () => ({ w: await api.user.writeQ(5), ...(await api.user.read()) }),
						async () => ({ w: "same", ...(await api.user.read()) })
					);
					const { w: ___w1, ...b1 } = refusedWrite.before;
					const { w: ___w2, ...a1 } = refusedWrite.after;
					expect(a1).toEqual(b1);
					const api2 = await loadShapes(mode, runtime, permissions);
					try {
						const missing = await across(
							api2,
							{ isolation: "full" },
							() => replace(api2),
							async () => ({ m: await api2.user.readMissing(), ...(await api2.user.read()) }),
							async () => ({ m: await api2.user.readMissing(), ...(await api2.user.read()) })
						);
						expect(missing.after).toEqual(missing.before);
						expect(missing.after.m.missing).toBe("<undef>");
						if (denies) {
							expect(missing.after.m.refused).toMatch(/^refused:/);
							expect(missing.after.descQ).toBe("<undef>");
							expect(missing.after.keysDeeper).toEqual([]);
							expect(missing.after.json).not.toContain('"deeper"');
						}
					} finally {
						await api2.shutdown();
					}
					if (denies) {
						expect(refusedWrite.after.descQ).toBe("<undef>");
						expect(refusedWrite.after.keysDeeper).toEqual([]);
						expect(refusedWrite.after.json).not.toContain('"deeper"');
					}
				} finally {
					await api.shutdown();
				}
			});

			it("writes after the replace stay in the run, for a caller outside the owner, and a second run never sees them", async () => {
				const api = await loadShapes(mode, runtime, permissions);
				try {
					let release;
					const gate = new Promise((resolve) => {
						release = resolve;
					});
					const makeRun = () => {
						let started;
						const open = new Promise((resolve) => {
							started = resolve;
						});
						const writer = (writes) =>
							api.slothlet.context.run({}, async () => {
								const before = await api.user.readW();
								started();
								await gate;
								const wrote = writes ? { a: await api.user.writeA(7), nw: await api.user.writeNew(7), m: await api.user.mapSet(7) } : null;
								return { before, wrote, after: await api.user.readW() };
							});
						return { open, writer };
					};
					const one = makeRun();
					const two = makeRun();
					const runOne = one.writer(true);
					const runTwo = two.writer(false);
					await Promise.all([one.open, two.open]);
					replace(api);
					release();
					const first = await runOne;
					const second = await runTwo;
					// The writing run reads what it wrote, where it wrote it.
					expect(first.wrote).toEqual({ a: "ok", nw: "ok", m: denies ? first.wrote.m : "ok" });
					expect(first.after.a).toBe(7);
					expect(first.after.nw).toBe(7);
					if (!denies) expect(first.after.m).toBe(7);
					// A second run started at the same version reads the old content, not the first run's writes.
					expect(second.after).toEqual(second.before);
					expect(second.after.a).toBe(1);
					expect(second.after.nw).toBe("<undef>");
					// The module's own object was not written to.
					// (A parent replace assigns into that same object, so it holds the host's new member now, never the run's write.)
					const hostValue = where === "parent" ? 9 : 1;
					expect(await api.data.origOpenA()).toBe(hostValue);
					expect(await api.data.origNw()).toBeUndefined();
					expect(await api.data.origMapK()).toBe(hostValue);
				} finally {
					await api.shutdown();
				}
			});
		});
	});

	it("a deny on deeper alone leaves open.a writable after a replace, and the write stays in the run", async () => {
		const api = await loadShapes(mode, runtime, {
			policy: "allow",
			rules: [{ caller: "user.**", target: "data.obj.deep.deeper.**", effect: "deny" }]
		});
		try {
			const { before, after } = await across(
				api,
				{},
				() => SHAPE_REPLACES.grand(api),
				async () => ({ w: await api.user.writeA(3), r: await api.user.readW() }),
				async () => ({ w: await api.user.writeA(7), r: await api.user.readW() })
			);
			expect(before.w).toBe("ok");
			expect(before.r.a).toBe(3);
			expect(after.w).toBe("ok");
			expect(after.r.a).toBe(7);
			expect(after.r.q).toMatch(/^refused:/);
			expect(await api.data.origOpenA()).toBe(1);
		} finally {
			await api.shutdown();
		}
	});

	it.each(["none", "grand", "root"])(
		"the owner's own writes land in the run, as plain JS lets the owner write its data (the host replacing: %s)",
		async (where) => {
			const api = await loadShapes(mode, runtime, SHAPE_RULES["a deny on deeper, list and map"]);
			try {
				const { before, after } = await across(
					api,
					{},
					() => {
						if (where !== "none") SHAPE_REPLACES[where](api);
					},
					async () => {
						await api.user.read();
						return api.data.own.rd();
					},
					async () => ({ wrote: await api.data.own.wr(7), read: await api.data.own.rd() })
				);
				expect(before.a).toBe(1);
				expect(after.wrote).toEqual({ m: "ok", a: "ok", n: "ok" });
				expect(after.read).toEqual({ a: 7, nw: 7, m: 7 });
				expect(await api.data.origOpenA()).toBe(1);
				expect(await api.data.origMapK()).toBe(1);
			} finally {
				await api.shutdown();
			}
		}
	);
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
])("#1465 listing and serializing after a replace ($mode, $runtime)", ({ mode, runtime }) => {
	const DENY = SHAPE_RULES["a deny on deeper, list and map"];

	describe.each(Object.keys(SHAPE_REPLACES))("the host replacing the %s", (where) => {
		it.each([
			["no options", {}],
			["partial isolation", { isolation: "partial" }],
			["full isolation", { isolation: "full" }]
		])("JSON of the object holding a denied array and a denied object omits both, in a run with %s", async (_label, options) => {
			const api = await loadShapes(mode, runtime, DENY);
			try {
				const { before, after } = await across(
					api,
					options,
					() => SHAPE_REPLACES[where](api),
					() => api.user.read(),
					() => api.user.read()
				);
				expect(before.json).not.toMatch(/^refused:/);
				expect(after.json).toBe(before.json);
				expect(after.json).not.toContain('"list"');
				expect(after.json).not.toContain('"deeper"');
				expect(after.keysDeep).toEqual(before.keysDeep);
				expect(after.keysDeeper).toEqual([]);
				expect(after.spread).toEqual(before.spread);
				expect(after.forin).toEqual(before.forin);
			} finally {
				await api.shutdown();
			}
		});
	});

	it("after a root replace the object holding denied members lists and serializes without them, in a run and with no run", async () => {
		const api = await loadShapes(mode, runtime, DENY);
		try {
			const plainBefore = await api.user.read();
			const { before, after } = await across(
				api,
				{},
				() => SHAPE_REPLACES.root(api),
				() => api.user.read(),
				() => api.user.read()
			);
			expect(after.keysDeep).toEqual(before.keysDeep);
			expect(after.keysDeeper).toEqual(before.keysDeeper);
			expect(after.spread).toEqual(before.spread);
			expect(after.forin).toEqual(before.forin);
			expect(after.json).toBe(before.json);
			// With no run: the same members are left out of what lists the object, whatever content the host holds now.
			const plainAfter = await api.user.read();
			for (const key of ["keysDeep", "ownDeep", "keysDeeper", "ownDeeper", "spread", "forin", "forinDeeper", "inDeeper"]) {
				expect(plainAfter[key]).toEqual(plainBefore[key]);
			}
			expect(plainAfter.keysDeep).not.toContain("deeper");
			expect(plainAfter.keysDeep).not.toContain("list");
			expect(plainAfter.json).not.toMatch(/^refused:/);
			expect(plainAfter.json).not.toContain('"deeper"');
			expect(plainAfter.json).not.toContain('"list"');
		} finally {
			await api.shutdown();
		}
	});
});
