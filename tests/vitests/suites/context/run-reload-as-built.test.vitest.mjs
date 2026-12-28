/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-reload-as-built.test.vitest.mjs
 *	@Date: 2026-12-27T22:01:26-08:00 (1798437686)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:00:00-08:00 (1798441200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reload leaves at a member of a module mounted over an object the host wrote: what the module's last
 * build put there follows the file, and what was written since stays, inside a run and outside one. Also: an element that
 * left its array does not make another read of the array answer the array itself, and a member a nested run fixes reads
 * as a plain object's would (#2017).
 *
 * Fixtures are written at run time: `api/tree/first/a.mjs` builds `api.tree.first`; `mod-*\/hns.mjs` is the module mounted
 * at `tree.first.hns`, rewritten before a reload where the row changes the file; `other/leaf.mjs` is the folder a run adds
 * to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-reload-as-built");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");
let seq = 0;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	writeFileSync(path.join(BASE, "tree", "first", "a.mjs"), "export const a = 1;\n");
	writeFileSync(path.join(OTHER, "leaf.mjs"), "export const leaf = () => 1;\n");
	writeFileSync(
		path.join(BASE, "reader.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export const look = (keys) => {",
			"	const holder = keys.slice(0, -1).reduce((node, key) => node[key], self);",
			"	const last = keys[keys.length - 1];",
			"	const tried = (act) => {",
			"		try {",
			"			return String(JSON.stringify(act()));",
			"		} catch (error) {",
			"			return error.code ?? error.name;",
			"		}",
			"	};",
			"	return [",
			"		tried(() => holder[last]),",
			"		tried(() => Object.getOwnPropertyDescriptor(holder, last)?.value),",
			"		tried(() => Object.keys(holder).includes(last) && holder),",
			"		tried(() => holder)",
			"	];",
			"};",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api = null;
afterEach(async () => {
	await api?.slothlet?.shutdown?.();
	api = null;
});

/**
 * Load the base, let the host write an object at `tree.first.hns`, and mount the module over it.
 * @param {{mode: string, runtime: string}} cfg - The config.
 * @param {string} source - The module's source.
 * @param {{isolation?: string, rules?: object[]}} [options] - The run isolation and any permission rules.
 * @returns {Promise<string>} The module's file.
 */
async function mount(cfg, source, { isolation = "full", rules } = {}) {
	const folder = path.join(ROOT, `mod-${++seq}`);
	mkdirSync(folder, { recursive: true });
	const file = path.join(folder, "hns.mjs");
	writeFileSync(file, source);
	api = await slothlet({
		base: BASE,
		...cfg,
		silent: true,
		scope: { isolation },
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } },
		...(rules ? { permissions: { policy: "allow", rules } } : {})
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1 };
	await api.slothlet.api.add("tree.first.hns", folder, { id: "M" });
	await api.tree.first.hns.ready?.();
	return file;
}

/**
 * The module's source, as first loaded or as changed.
 * @param {boolean} changed - Whether the file has changed.
 * @returns {string} The source.
 */
function values(changed) {
	const n = changed ? 5 : 1;
	return [
		"export default () => 1;",
		"export const ready = () => true;",
		`export const num = ${n};`,
		`export const nul = ${changed ? 5 : "null"};`,
		`export const obj = { n: ${n} };`,
		`export const list = [${n}, 2];`,
		`export const map = new Map([["k", ${n}]]);`,
		`export const set = new Set([${n}]);`,
		`export const date = new Date(${n});`,
		`export const typed = Uint8Array.of(${n});`,
		`export const re = /a${n}/;`,
		`export const buf = Uint8Array.of(${n}).buffer;`,
		`export const view = new DataView(Uint8Array.of(${n}).buffer);`,
		`export const turns = ${changed ? "[5, 6]" : "{ n: 1 }"};`,
		""
	].join("\n");
}

/** Each kind: how it reads, how it is written, and what the written value reads as. */
const KINDS = {
	num: { read: (h) => h.num, write: (h) => (h.num = 9), was: 1, file: 5, written: 9 },
	nul: { read: (h) => h.nul, write: (h) => (h.nul = 9), was: null, file: 5, written: 9 },
	obj: { read: (h) => h.obj.n, write: (h) => (h.obj.n = 9), was: 1, file: 5, written: 9 },
	list: { read: (h) => [...h.list], write: (h) => h.list.push(9), was: [1, 2], file: [5, 2], written: [1, 2, 9] },
	map: { read: (h) => h.map.get("k"), write: (h) => h.map.set("k", 9), was: 1, file: 5, written: 9, builtin: true },
	set: { read: (h) => [...h.set], write: (h) => h.set.add(9), was: [1], file: [5], written: [1, 9], builtin: true },
	date: { read: (h) => h.date.getTime(), write: (h) => h.date.setTime(9), was: 1, file: 5, written: 9, builtin: true },
	typed: { read: (h) => h.typed[0], write: (h) => (h.typed[0] = 9), was: 1, file: 5, written: 9, builtin: true },
	re: {
		read: (h) => [h.re.source, h.re.lastIndex],
		write: (h) => (h.re.lastIndex = 9),
		was: ["a1", 0],
		file: ["a5", 0],
		written: ["a1", 9]
	},
	buf: { read: (h) => new Uint8Array(h.buf)[0], write: (h) => (new Uint8Array(h.buf)[0] = 9), was: 1, file: 5, written: 9 },
	view: { read: (h) => h.view.getUint8(0), write: (h) => h.view.setUint8(0, 9), was: 1, file: 5, written: 9 },
	turns: {
		read: (h) => Object.entries(h.turns),
		write: (h) => (h.turns.n = 9),
		was: [["n", 1]],
		file: [
			["0", 5],
			["1", 6]
		],
		written: [["n", 9]]
	}
};

/**
 * Read every kind.
 * @param {object} h - The mount.
 * @param {string[]} names - The kinds.
 * @returns {object} What each reads.
 */
const readAll = (h, names) => Object.fromEntries(names.map((name) => [name, KINDS[name].read(h)]));

/**
 * What each kind has to read.
 * @param {string[]} names - The kinds.
 * @param {"was"|"file"|"written"} which - Which answer.
 * @returns {object} The answers.
 */
const answers = (names, which) => Object.fromEntries(names.map((name) => [name, KINDS[name][which]]));

/**
 * Write every kind.
 * @param {object} h - The mount.
 * @param {string[]} names - The kinds.
 * @returns {void}
 */
const writeAll = (h, names) => names.forEach((name) => KINDS[name].write(h));

const ALL = Object.keys(KINDS);
const RELOADS = [(tree) => tree.slothlet.api.reload("M"), (tree) => tree.slothlet.api.reload("tree.first.hns")];

/**
 * Reload twice, by id and by path, reading after each.
 * @param {object} tree - `api` or a run's view.
 * @param {string[]} names - The kinds.
 * @param {object} expected - What each reload has to leave.
 * @returns {Promise<void>}
 */
async function reloadTwice(tree, names, expected) {
	for (const reload of RELOADS) {
		await reload(tree);
		await tree.tree.first.hns.ready?.();
		expect(readAll(tree.tree.first.hns, names)).toEqual(expected);
	}
}

const RUNS = [
	{ run: "a full run", isolation: "full", own: false },
	{ run: "a full run with a tree of its own", isolation: "full", own: true },
	{ run: "a partial run", isolation: "partial", own: false },
	{ run: "a partial run with a tree of its own", isolation: "partial", own: true }
];

/**
 * Run `body` in a run of the row's kind.
 * @param {boolean} own - Whether the run takes a tree of its own first.
 * @param {function(object): Promise<void>} body - The row.
 * @returns {Promise<void>}
 */
function inRun(own, body) {
	return api.slothlet.context.run.self({}, async (view) => {
		if (own) await view.slothlet.api.add("runOwn", OTHER);
		await body(view);
	});
}

describe.each(CONFIGS)("a reload of a module mounted over a host object ($mode, $runtime)", (cfg) => {
	describe.each([false, true])("file changed: %s", (changed) => {
		const unwritten = changed ? "file" : "was";
		// A written array of a changed file is not part of this: the file's own array is what a module at its own path answers.
		const written = changed ? ALL.filter((name) => name !== "list" && name !== "turns") : ALL;

		it("outside a run, what nothing wrote follows the file", async () => {
			const file = await mount(cfg, values(false));
			writeFileSync(file, values(changed));
			await reloadTwice(api, ALL, answers(ALL, unwritten));
		});

		it.each(changed ? [] : RUNS)("$run: what nothing wrote follows the file", async ({ isolation, own }) => {
			const file = await mount(cfg, values(false), { isolation });
			await inRun(own, async (view) => {
				expect(readAll(view.tree.first.hns, ALL)).toEqual(answers(ALL, "was"));
				writeFileSync(file, values(changed));
				await reloadTwice(view, ALL, answers(ALL, unwritten));
			});
			if (isolation === "full") expect(readAll(api.tree.first.hns, ALL)).toEqual(answers(ALL, "was"));
		});

		it.each(RUNS)("$run: what the run wrote stays", async ({ isolation, own }) => {
			const file = await mount(cfg, values(false), { isolation });
			await inRun(own, async (view) => {
				writeAll(view.tree.first.hns, written);
				writeFileSync(file, values(changed));
				const expected = answers(written, "written");
				// An object the file made an array takes the file's array, whatever was written into the object.
				if (changed && written.includes("turns")) expected.turns = KINDS.turns.file;
				await reloadTwice(view, written, expected);
			});
		});

		it.each(RUNS.filter((row) => row.own))("$run: what the host wrote through api during the run stays", async ({ isolation, own }) => {
			const file = await mount(cfg, values(false), { isolation });
			const names = ["num", "nul", "obj", "map", "set", "date", "typed"];
			await inRun(own, async (view) => {
				writeAll(api.tree.first.hns, names);
				writeFileSync(file, values(changed));
				await reloadTwice(view, names, answers(names, "written"));
			});
		});

		it("what the host wrote before the run stays in the run", async () => {
			const file = await mount(cfg, values(false));
			const names = ["num", "nul", "obj"];
			writeAll(api.tree.first.hns, names);
			await inRun(true, async (view) => {
				writeFileSync(file, values(changed));
				await reloadTwice(view, names, answers(names, "written"));
			});
		});
	});
});

/** Members a reload has to tell apart, beside the plain kinds. */
function members(changed) {
	const n = changed ? 5 : 1;
	return [
		"export default () => 1;",
		"export const ready = () => true;",
		`export const acc = { get x() { return ${n}; } };`,
		`export const sym = { [Symbol.for("s")]: ${n} };`,
		`export const hid = Object.defineProperty({}, "h", { value: ${n}, writable: true, configurable: true });`,
		`export const gone = ${n};`,
		changed ? "export const added = 5;" : "",
		`export const und = ${changed ? 5 : "undefined"};`,
		"class Svc { constructor(v) { this.n = v; } }",
		`export const svc = new Svc(${n});`,
		`export const closed = Object.preventExtensions({ n: ${n} });`,
		`export const prox = new Proxy({ n: ${n} }, {});`,
		`export const arr = [${n}];`,
		""
	].join("\n");
}

const MEMBERS = {
	acc: (h) => h.acc.x,
	sym: (h) => h.sym[Symbol.for("s")],
	hid: (h) => h.hid.h,
	gone: (h) => h.gone,
	und: (h) => h.und,
	svc: (h) => h.svc.n,
	closed: (h) => h.closed.n,
	prox: (h) => h.prox.n,
	arr: (h) => h.arr[0]
};
const readMembers = (h) => Object.fromEntries(Object.entries(MEMBERS).map(([name, read]) => [name, read(h)]));
const builtMembers = (n, und) => ({ acc: n, sym: n, hid: n, gone: n, und, svc: n, closed: n, prox: n, arr: n });

describe.each(CONFIGS)("a reload tells a module's other members apart ($mode, $runtime)", (cfg) => {
	describe.each([null, ...RUNS.filter((row) => row.isolation === "full")])("$run", (row) => {
		const within = (body) => (row === null ? body(api) : inRun(row.own, body));

		it.each(row === null ? [false, true] : [false])("file changed: %s, nothing written at all", async (changed) => {
			const file = await mount(cfg, members(false));
			await within(async (tree) => {
				writeFileSync(file, members(changed));
				await RELOADS[0](tree);
				await tree.tree.first.hns.ready();
				expect(readMembers(tree.tree.first.hns)).toEqual(changed ? builtMembers(5, 5) : builtMembers(1, undefined));
			});
		});

		it.each(row === null ? [] : [row])("what was written, deleted and added again, or added beside the file's own stays", async () => {
			const file = await mount(cfg, members(false));
			await within(async (tree) => {
				const h = tree.tree.first.hns;
				delete h.gone;
				h.gone = 9;
				h.added = 9;
				h.svc.extra = 9;
				h.arr.extra = 9;
				writeFileSync(file, members(true));
				await RELOADS[0](tree);
				await tree.tree.first.hns.ready();
				const after = tree.tree.first.hns;
				expect([after.gone, after.added]).toEqual([9, 9]);
			});
		});
	});
});

describe.each(CONFIGS)("a module mounted below the mount stays through its reload in a run ($mode, $runtime)", (cfg) => {
	it("the lazy node not yet loaded and the module below both answer", async () => {
		const file = await mount(cfg, values(false));
		const below = path.join(ROOT, `below-${++seq}`);
		mkdirSync(path.join(below, "deep"), { recursive: true });
		writeFileSync(path.join(below, "deep", "leaf.mjs"), "export const k = 1;\nexport const j = 2;\n");
		await api.slothlet.api.add("tree.first.hns.sub", below, { id: "B" });
		await inRun(true, async (view) => {
			writeFileSync(file, values(true));
			await RELOADS[0](view);
			await view.tree.first.hns.sub.deep.leaf.k;
			expect(view.tree.first.hns.sub.deep.leaf.k).toBe(1);
		});
	});
});

const ARRAYS = [
	{ shape: "one element", source: "[1, { c: 1 }]", at: [1] },
	{ shape: "two elements", source: "[{ c: 1 }, { c: 2 }]", at: [1] },
	{ shape: "an element two levels down", source: "[1, { d: { c: 1 } }]", at: [1, "d"] },
	{ shape: "an array in an array", source: "[1, [2, { c: 1 }]]", at: [1, 1] }
];
const walk = (root, keys) => keys.reduce((node, key) => node[key], root);

describe.each(CONFIGS)("an array a module exports after a run reloads it ($mode, $runtime)", (cfg) => {
	it.each(ARRAYS)("$shape: the instance's element is not the array itself", async ({ source, at }) => {
		// By id and by path inside the run, and in full after it: a run refuses a reload of the whole instance.
		for (const reload of [...RELOADS, null]) {
			await mount(cfg, `export default () => 1;\nexport const ready = () => true;\nexport const l = ${source};\n`);
			await inRun(true, async (view) => {
				walk(view.tree.first.hns.l, at);
				if (reload === null) return;
				await reload(view);
				await view.tree.first.hns.ready?.();
				expect(walk(view.tree.first.hns.l, at)).not.toBe(view.tree.first.hns.l);
				expect(walk(api.tree.first.hns.l, at)).not.toBe(api.tree.first.hns.l);
			});
			if (reload === null) await api.slothlet.reload();
			await api.tree.first.hns.ready?.();
			expect(walk(api.tree.first.hns.l, at)).not.toBe(api.tree.first.hns.l);
			await api.slothlet.shutdown();
		}
	});

	it("an array that does hold itself still answers itself", async () => {
		await mount(cfg, "export default () => 1;\nexport const ready = () => true;\nexport const l = [1];\nl.push(l);\n");
		await inRun(true, async (view) => {
			expect(view.tree.first.hns.l[1]).toBe(view.tree.first.hns.l);
			await RELOADS[0](view);
			await view.tree.first.hns.ready?.();
			expect(view.tree.first.hns.l[1]).toBe(view.tree.first.hns.l);
		});
		expect(api.tree.first.hns.l[1]).toBe(api.tree.first.hns.l);
	});
});

const FIXED = { "a number": () => 9 };

describe.each(CONFIGS)("a member a nested run fixes ($mode, $runtime)", (cfg) => {
	it.each(Object.keys(FIXED))("holding %s reads in the nested run, and the outer run keeps its own", async (kind) => {
		await mount(cfg, "export default () => 1;\nexport const ready = () => true;\nexport const held = 1;\n");
		await inRun(false, async (outer) => {
			const value = FIXED[kind]();
			await outer.slothlet.context.run.self({}, async (inner) => {
				const node = inner.tree.first.hns;
				Object.defineProperty(node, "held", { value, writable: false, configurable: false });
				expect(node.held).toBe(node.held);
				expect(Object.getOwnPropertyDescriptor(node, "held").configurable).toBe(false);
				expect(typeof value === "function" ? node.held() : typeof value === "object" ? node.held.n : node.held).toBe(9);
				expect(Reflect.deleteProperty(node, "held")).toBe(false);
				expect(Reflect.defineProperty(node, "held", { value: 2 })).toBe(false);
			});
			expect(outer.tree.first.hns.held).toBe(1);
			expect(Object.getOwnPropertyDescriptor(outer.tree.first.hns, "held").configurable).toBe(true);
		});
		expect(api.tree.first.hns.held).toBe(1);
	});
});

const DENIED = ["secret", "deep", "stored"];

describe.each(CONFIGS)("a read deny holds through a reload in a run ($mode, $runtime)", (cfg) => {
	it.each(RUNS)("$run: nothing denied comes out", async ({ isolation, own }) => {
		const rules = [
			{ caller: "**", target: "tree.first.hns.secret", effect: "deny" },
			{ caller: "**", target: "tree.first.hns.obj.deep", effect: "deny" },
			{ caller: "**", target: "tree.first.hns.made.stored", effect: "deny" }
		];
		const source = "export default () => 1;\nexport const ready = () => true;\nexport const secret = 1;\nexport const obj = { deep: 1 };\n";
		const file = await mount(cfg, source, { isolation, rules });
		await inRun(own, async (view) => {
			view.tree.first.hns.secret = 4444;
			view.tree.first.hns.obj.deep = 4444;
			view.tree.first.hns.made = { stored: 4444 };
			writeFileSync(file, source);
			await RELOADS[0](view);
			await view.tree.first.hns.ready?.();
			const paths = { secret: ["secret"], deep: ["obj", "deep"], stored: ["made", "stored"] };
			for (const name of DENIED) {
				const seen = await view.reader.look(["tree", "first", "hns", ...paths[name]]);
				expect(seen.join(" ")).not.toContain("4444");
				expect(seen[0]).toBe("PERMISSION_DENIED");
			}
		});
	});
});

/**
 * A base of its own holding `data.obj`, a plain object, and `data.made`, an instance of a class with an object member.
 * @param {{mode: string, runtime: string}} cfg - The config.
 * @param {boolean} own - Whether the run gets a tree of its own.
 * @param {function(object): *} body - What the run does.
 * @returns {Promise<void>} When the run has ended.
 */
async function inDataRun(cfg, own, body) {
	const base = path.join(ROOT, "data-base");
	mkdirSync(path.join(base, "data"), { recursive: true });
	writeFileSync(path.join(base, "data", "obj.mjs"), "export default { dat: 1, child: { n: 1 } };\n");
	writeFileSync(path.join(base, "data", "made.mjs"), "class Made {\n\tchild = { n: 1 };\n}\nexport default new Made();\n");
	api = await slothlet({ base, ...cfg, silent: true, scope: { isolation: "full" } });
	await api.data.obj.dat;
	await api.data.made.child?.n;
	await inRun(own, body);
}

describe.each(CONFIGS)("a definition on a member of a run's own copy ($mode, $runtime)", (cfg) => {
	const DEFINITIONS = {
		"read-only": { writable: false },
		"not enumerable": { enumerable: false },
		"not configurable": { configurable: false },
		fixed: { writable: false, configurable: false }
	};

	describe.each([false, true])("defined after the run has its own tree: %s", (after) => {
		it.each(Object.keys(DEFINITIONS))("%s, on a class instance's member: a write below it stays the run's", async (name) => {
			await inDataRun(cfg, false, async (view) => {
				const define = () => Object.defineProperty(view.data.made, "child", DEFINITIONS[name]);
				if (!after) define();
				await view.slothlet.api.add("runOwn", OTHER);
				if (after) define();
				view.data.made.child.n = 2;
				expect(view.data.made.child.n).toBe(2);
			});
			expect(api.data.made.child.n).toBe(1);
		});
	});

	describe.each([false, true])("with a tree of its own: %s", (own) => {
		it.each([true, false])("keeps the order of the keys after a seal (configurable: false named: %s)", async (named) => {
			await inDataRun(cfg, false, async (outer) => {
				const body = async (view) => {
					const added = { value: 6, enumerable: true, ...(named ? { configurable: false } : {}) };
					const plain = { dat: 1, child: { n: 1 } };
					Object.defineProperty(plain, "nu", added);
					Object.defineProperty(view.data.obj, "nu", added);
					Object.seal(plain);
					Object.seal(view.data.obj);
					expect(Object.keys(view.data.obj)).toEqual(Object.keys(plain));
				};
				if (!own) return outer.slothlet.context.run.self({}, body);
				await outer.slothlet.api.add("runOwn", OTHER);
				await body(outer);
			});
			expect(Object.keys(api.data.obj)).toEqual(["dat", "child"]);
		});
	});
});

const BUILTINS = ["map", "set", "date", "typed", "re", "buf", "view"];

describe.each(CONFIGS)("what was written over the mount stays at a reload ($mode, $runtime)", (cfg) => {
	/**
	 * Run `body` in a run opened in a full run that has a tree of its own.
	 * @param {function(object): Promise<void>} body - The row.
	 * @returns {Promise<void>}
	 */
	const nested = (body) => inRun(true, (outer) => outer.slothlet.context.run.self({}, body));

	it("a host write from before a nested run stays in it", async () => {
		await mount(cfg, values(false));
		api.tree.first.hns.num = 9;
		await nested(async (view) => {
			await RELOADS[0](view);
			await view.tree.first.hns.ready?.();
			expect(view.tree.first.hns.num).toBe(9);
		});
	});

	it("a member of a class instance written before a nested run stays in it", async () => {
		await mount(cfg, members(false));
		api.tree.first.hns.svc.n = 9;
		await nested(async (view) => {
			await RELOADS[0](view);
			await view.tree.first.hns.ready();
			expect(view.tree.first.hns.svc.n).toBe(9);
		});
	});

	it.each(RUNS)("$run: built-ins the host changed before it stay changed", async ({ isolation, own }) => {
		await mount(cfg, values(false), { isolation });
		writeAll(api.tree.first.hns, BUILTINS);
		await inRun(own, async (view) => {
			await reloadTwice(view, BUILTINS, answers(BUILTINS, "written"));
		});
	});
});

const KIND_AFTER = {
	"an array": {
		source: "[5, 6]",
		entries: [
			["0", 5],
			["1", 6]
		]
	},
	"a function": { source: "Object.assign(() => 5, { k: 5 })", entries: [["k", 5]] },
	"a class instance": { source: "new (class C { constructor() { this.k = 5; } })()", entries: [["k", 5]] }
};
const turned = (source, fallback) =>
	`${fallback ? "export default () => 1;\n" : ""}export const ready = () => true;\nexport const turns = ${source};\n`;

describe.each(CONFIGS)("an object the file makes another kind, over a host object ($mode, $runtime)", (cfg) => {
	describe.each([true, false])("default function: %s", (fallback) => {
		it.each(Object.keys(KIND_AFTER))("made %s: no member of the object is on it", async (kind) => {
			const { source, entries } = KIND_AFTER[kind];
			for (const write of fallback ? [true, false] : [false]) {
				const file = await mount(cfg, turned("{ n: 1 }", fallback));
				if (write) api.tree.first.hns.turns.n = 9;
				writeFileSync(file, turned(source, fallback));
				await RELOADS[0](api);
				await api.tree.first.hns.ready();
				const after = api.tree.first.hns.turns;
				expect(Object.entries(after)).toEqual(entries);
				expect(Object.keys(after)).toEqual(entries.map(([key]) => key));
				expect("n" in after).toBe(false);
				await api.slothlet.shutdown();
			}
		});

		it.each(fallback ? [false] : [true, false])("still an object, written: %s", async (write) => {
			const file = await mount(cfg, turned("{ n: 1 }", fallback));
			if (write) api.tree.first.hns.turns.n = 9;
			writeFileSync(file, turned("{ n: 5, m: 6 }", fallback));
			await RELOADS[0](api);
			await api.tree.first.hns.ready();
			expect(Object.entries(api.tree.first.hns.turns)).toEqual([
				["n", write ? 9 : 5],
				["m", 6]
			]);
		});
	});
});

const DEFINED = {
	"a getter": { key: "made", twice: true, define: () => ({ get: () => 9, enumerable: true, configurable: true }) },
	"a getter with a setter": {
		key: "made",
		twice: true,
		define: () => ({ get: () => 9, set: () => {}, enumerable: true, configurable: true })
	},
	"a value": { key: "made", define: () => ({ value: 9, writable: true, enumerable: true, configurable: true }) },
	"a hidden member": { key: "made", define: () => ({ value: 9, writable: true, enumerable: false, configurable: true }) },
	"a member that is not configurable": { key: "made", twice: true, define: () => ({ value: 9, enumerable: true, configurable: false }) },
	"a value over the file's own member": { key: "num", define: () => ({ value: 9, writable: true, enumerable: true, configurable: true }) }
};
const numbered = (n) => `export default () => 1;\nexport const ready = () => true;\nexport const num = ${n};\n`;

describe.each(CONFIGS)("a definition on a mount over a host object stays through a reload ($mode, $runtime)", (cfg) => {
	describe.each([false, true])("file changed: %s", (changed) => {
		it.each(Object.keys(DEFINED))("%s", async (kind) => {
			const { key, twice, define } = DEFINED[kind];
			const file = await mount(cfg, numbered(1));
			Object.defineProperty(api.tree.first.hns, key, define());
			expect(api.tree.first.hns[key]).toBe(9);
			writeFileSync(file, numbered(changed ? 5 : 1));
			for (const reload of twice ? RELOADS : [RELOADS[0]]) {
				await reload(api);
				await api.tree.first.hns.ready();
				expect(api.tree.first.hns[key]).toBe(9);
			}
		});
	});
});

const NESTED = { run: "a run opened in a run", isolation: "full", own: true, nested: true };
const EVERY_RUN = [...RUNS, NESTED];
const opened = (nested, own, body) => inRun(own, nested ? (outer) => outer.slothlet.context.run.self({}, body) : body);
const FOLLOWING = ["num", "nul", "obj", "turns"];
const MEMBER_WRITES = {
	und: (h) => (h.und = 9),
	gone: (h) => (h.gone = 9),
	svc: (h) => (h.svc.n = 9),
	closed: (h) => (h.closed.n = 9),
	sym: (h) => (h.sym[Symbol.for("s")] = 9),
	hid: (h) => (h.hid.h = 9),
	arr: (h) => (h.arr[0] = 9)
};
const MEMBER_NAMES = Object.keys(MEMBER_WRITES);
const only = (h, names) => Object.fromEntries(names.map((name) => [name, MEMBERS[name](h)]));
const same = (names, value) => Object.fromEntries(names.map((name) => [name, value]));

describe.each(CONFIGS)("a reload in a run follows the file only where nothing was written ($mode, $runtime)", (cfg) => {
	describe.each(EVERY_RUN)("$run", ({ isolation, own, nested }) => {
		it("nothing written: what can be shown unchanged follows the file", async () => {
			const file = await mount(cfg, values(false), { isolation });
			await opened(nested, own, async (view) => {
				readAll(view.tree.first.hns, FOLLOWING);
				writeFileSync(file, values(true));
				await reloadTwice(view, FOLLOWING, answers(FOLLOWING, "file"));
			});
		});

		it("nothing written: an added, an unset and a closed member follow the file", async () => {
			const file = await mount(cfg, members(false), { isolation });
			await opened(nested, own, async (view) => {
				writeFileSync(file, members(true));
				for (const reload of RELOADS) {
					await reload(view);
					await view.tree.first.hns.ready();
					expect(only(view.tree.first.hns, ["und", "gone", "closed"])).toEqual(same(["und", "gone", "closed"], 5));
					expect(view.tree.first.hns.added).toBe(5);
				}
			});
		});

		it.each([false, true])("written by the host before the run, file changed: %s", async (changed) => {
			const file = await mount(cfg, values(false), { isolation });
			const names = changed ? ALL.filter((name) => name !== "list" && name !== "turns") : ALL;
			writeAll(api.tree.first.hns, names);
			await opened(nested, own, async (view) => {
				writeFileSync(file, values(changed));
				await reloadTwice(view, names, answers(names, "written"));
			});
		});

		it.each(["the host, before the run", "the run"])("members written by %s stay", async (writer) => {
			const file = await mount(cfg, members(false), { isolation });
			if (writer !== "the run") MEMBER_NAMES.forEach((name) => MEMBER_WRITES[name](api.tree.first.hns));
			await opened(nested, own, async (view) => {
				if (writer === "the run") MEMBER_NAMES.forEach((name) => MEMBER_WRITES[name](view.tree.first.hns));
				writeFileSync(file, members(true));
				for (const reload of RELOADS) {
					await reload(view);
					await view.tree.first.hns.ready();
					expect(only(view.tree.first.hns, MEMBER_NAMES)).toEqual(same(MEMBER_NAMES, 9));
				}
			});
		});
	});

	it("written in a nested run, the plain kinds stay", async () => {
		const file = await mount(cfg, values(false));
		const names = ALL.filter((name) => name !== "list" && name !== "turns");
		await opened(true, true, async (view) => {
			writeAll(view.tree.first.hns, names);
			writeFileSync(file, values(true));
			await reloadTwice(view, names, answers(names, "written"));
		});
	});
});
