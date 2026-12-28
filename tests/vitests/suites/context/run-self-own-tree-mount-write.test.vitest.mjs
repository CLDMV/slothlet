/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-own-tree-mount-write.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:37:52-08:00 (1798087072)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write, a definition or a deletion a `run.self` view makes once the run has a tree of its own stays
 * in the run (CONTEXT-PROPAGATION.md, "run.self") at the members of a module's export added beside or below an object the
 * host wrote, and through a node the run read before it had that tree (#2284); a reload the run makes keeps what the run
 * wrote on a module's array. Where the add takes the slot of the host's object itself, a run with a tree of its own shares
 * that object (#2017), and those members are not part of this.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-self-mount-write");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");

/**
 * Write a fixture file.
 * @param {string} file - Path under ROOT.
 * @param {string[]} lines - Its lines.
 * @returns {void}
 */
function write(file, lines) {
	writeFileSync(path.join(ROOT, file), lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	write("api/tree/first/a.mjs", ["export const a = 1;"]);
	write("other/leaf.mjs", ["export const leaf = () => 1;"]);
	write("api/held.mjs", ["export const object = {};", "export const array = [];", "export const callable = () => 1;"]);
	write("api/maker.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export const make = async (name, descriptor) => {",
		"	const held = await self.held;",
		"	Object.defineProperty(held.made, name, descriptor);",
		"};"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = {
	off: null,
	precise: { policy: "allow" },
	fast: { policy: "allow", caller: { attribution: "fast" } }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of Object.keys(PERMISSIONS))
			for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, permissions, isolation });

const COLLISIONS = ["merge", "replace", "merge-replace"];

/**
 * Build the instance the shape's rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot where the shape says, with the row's collision mode.
 * @param {{mode: string, runtime: string, permissions: string, isolation: string}} cfg - The row's config.
 * @param {"down"|"object"} shape - Where the add mounts and what it brings.
 * @param {string} [collision="merge-replace"] - The collision mode the add mounts with.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function make(cfg, shape, collision = "merge-replace") {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1 };
	if (shape === "down") await api.slothlet.api.add("tree.first", { exports: { hns: fn() } }, { id: "F", collision: { mode: collision } });
	else await api.slothlet.api.add("tree.first.hns", { default: { y: 2 } }, { id: "F", collision: { mode: collision } });
	return api;
}

/**
 * A fresh function per row, the way a module's export is a fresh function per load.
 * @returns {Function} The function.
 */
function fn() {
	return function incoming() {
		return "fn";
	};
}

/**
 * Build the instance the member rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot with the row's collision mode, its function holding a member of its own and bringing an object and members of
 * its own beside it.
 * @param {{mode: string, runtime: string, permissions: string, isolation: string}} cfg - The row's config.
 * @param {string} collision - The collision mode the add mounts with.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function makeMember(cfg, collision) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1, dup: 1 };
	const held = fn();
	held.own = 1;
	await api.slothlet.api.add(
		"tree.first.hns",
		{ default: held, cfg: { a: 1 }, extra: 2, dup: 2 },
		{ id: "F2", collision: { mode: collision } }
	);
	return api;
}

let api;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

// At the member's own path (`mount`) a run with a tree of its own shares the host's object (#2017).
for (const shape of ["down", "object"]) {
	describe(`a run's own tree holds the merge-replace mount with write state of its own (${shape})`, () => {
		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a write through the view stays in the run, and the run reads it inside",
			async (cfg) => {
				api = await make(cfg, shape);
				// A run without a tree of its own writes through the node the host held: the instance answers it.
				const node = api.tree.first.hns;
				await api.slothlet.context.run({}, async () => {
					node.x = 5;
				});
				expect(api.tree.first.hns.x).toBe(5);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					expect(view.tree.first.hns.x).toBe(5);
					view.tree.first.hns.x = 9;
					expect(view.tree.first.hns.x).toBe(9);
				});
				// Once the run has a tree of its own, its change lands there, under either isolation.
				expect(api.tree.first.hns.x).toBe(5);
			}
		);

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a definition through the view stays in the run", async (cfg) => {
			api = await make(cfg, shape);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				Object.defineProperty(view.tree.first.hns, "made", { value: 7, writable: true, enumerable: true, configurable: true });
				expect(view.tree.first.hns.made).toBe(7);
			});
			expect(api.tree.first.hns.made).toBe(undefined);
		});

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a deletion through the view stays in the run", async (cfg) => {
			api = await make(cfg, shape);
			const node = api.tree.first.hns;
			await api.slothlet.context.run({}, async () => {
				node.x = 5;
			});
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				delete view.tree.first.hns.x;
				expect(view.tree.first.hns.x).toBeUndefined();
			});
			expect(api.tree.first.hns.x).toBe(5);
		});
	});
}

// A run opened in a partial run starts from the instance and has no tree of its own, so its write reaches the instance.
// Under a tree of its own the run shares the host's object at these members (#2017).
for (const collision of COLLISIONS) {
	describe(`a member the add's value holds, written by a run opened in a partial run (${collision})`, () => {
		it.each(CONFIGS.filter(({ isolation }) => isolation === "partial"))(
			"$mode/$runtime/$permissions/$isolation: the write reaches the instance",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					await api.slothlet.context.run.self({}, async (inner) => {
						inner.tree.first.hns.own = 9;
						inner.tree.first.hns.cfg.a = 9;
						expect(inner.tree.first.hns.own).toBe(9);
						expect(inner.tree.first.hns.cfg.a).toBe(9);
					});
				});
				expect(api.tree.first.hns.own).toBe(9);
				expect(api.tree.first.hns.cfg.a).toBe(9);
			}
		);
	});
}

describe("a write made by a run opened in a partial run that has a tree of its own", () => {
	it.each(CONFIGS.filter(({ isolation }) => isolation === "partial"))(
		"$mode/$runtime/$permissions: reaches the instance, and the outer run reads its own",
		async (cfg) => {
			api = await makeMember(cfg, "merge");
			await api.slothlet.api.add("tree.first.fresh", { default: () => 1, cfg: { a: 1 } }, { id: "P" });
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				await api.slothlet.context.run.self({}, async (inner) => {
					inner.tree.first.fresh.cfg.a = 9;
				});
				expect(view.tree.first.fresh.cfg.a).toBe(1);
			});
			expect(api.tree.first.fresh.cfg.a).toBe(9);
		}
	);
});

const FULL = CONFIGS.filter(({ isolation }) => isolation === "full");
const ALL_TRUE = { value: 1, writable: true, enumerable: true, configurable: true };
const LATER = [
	{ later: "{ configurable: false }", change: { configurable: false } },
	{ later: "{ writable: false }", change: { writable: false } },
	{ later: "{ enumerable: false }", change: { enumerable: false } },
	{ later: "{ value: 5 }", change: { value: 5 } }
];

/**
 * Build the instance the held-node rows run on. Module code may write what another file made.
 * @param {{mode: string, runtime: string, permissions: string}} cfg - The row's config.
 * @returns {Promise<object>} The instance.
 */
async function makeHeld(cfg) {
	const permissions = PERMISSIONS[cfg.permissions];
	return slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: "full" },
		...(permissions ? { permissions: { ...permissions, rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {})
	});
}

for (const kind of ["object", "array", "callable"]) {
	for (const { later, change } of LATER) {
		describe(`a node read before the run had a tree of its own takes ${later} as a plain value does (${kind}, #2284)`, () => {
			it.each(FULL)("$mode/$runtime/$permissions: the run reads its own member and the instance holds none", async (cfg) => {
				const api = await makeHeld(cfg);
				const plain = Object.defineProperty({}, "ax", { ...ALL_TRUE });
				Object.defineProperty(plain, "ax", change);
				await api.slothlet.context.run.self({}, async (view) => {
					const node = (await view.held)[kind];
					Object.defineProperty(node, "ax", { ...ALL_TRUE });
					await view.slothlet.api.add("runOwn", OTHER);
					expect(Reflect.defineProperty(node, "ax", change)).toBe(true);
					for (const read of [node, (await view.held)[kind]]) {
						expect(read.ax).toBe(plain.ax);
						expect(Object.getOwnPropertyDescriptor(read, "ax")).toEqual(Object.getOwnPropertyDescriptor(plain, "ax"));
						expect(Object.keys(read)).toEqual(Object.keys(plain));
					}
				});
				const instance = (await api.held)[kind];
				expect(Object.getOwnPropertyDescriptor(instance, "ax")).toBeUndefined();
				expect(Object.keys(instance)).toEqual([]);
				await api.slothlet.shutdown();
			});
		});
	}
}

for (const { later, change } of LATER) {
	describe(`a member module code made on an object of the run takes ${later} as a plain one does`, () => {
		it.each(FULL)("$mode/$runtime/$permissions", async (cfg) => {
			const api = await makeHeld(cfg);
			const plain = Object.defineProperty({}, "m", { ...ALL_TRUE });
			Object.defineProperty(plain, "m", change);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				const held = await view.held;
				held.made = {};
				const node = held.made;
				await api.maker.make("m", { ...ALL_TRUE });
				expect(Reflect.defineProperty(node, "m", change)).toBe(true);
				expect(node.m).toBe(plain.m);
				expect(Object.getOwnPropertyDescriptor(node, "m")).toEqual(Object.getOwnPropertyDescriptor(plain, "m"));
			});
			await api.slothlet.shutdown();
		});
	});
}

describe("a definition that changes nothing on a getter held fixed is taken, as on a plain object", () => {
	it.each(FULL)("$mode/$runtime/$permissions", async (cfg) => {
		const api = await makeHeld(cfg);
		await api.slothlet.context.run.self({}, async (view) => {
			const held = await view.held;
			held.made = {};
			const node = held.made;
			Object.defineProperty(node, "g", { get: () => 8, configurable: false });
			await view.slothlet.api.add("runOwn", OTHER);
			expect(Reflect.defineProperty(node, "g", { configurable: false })).toBe(true);
			expect(node.g).toBe(8);
			expect(Object.getOwnPropertyDescriptor(node, "g")).toMatchObject({ enumerable: false, configurable: false });
			expect(Reflect.defineProperty(node, "g", { get: () => 9 })).toBe(false);
			expect(node.g).toBe(8);
		});
		await api.slothlet.shutdown();
	});
});

/** The changes a run makes to the array an add brings, or beside it, and what the plain value holds after them. */
const ARRAY_CHANGES = [
	{ change: "an array it never touched", make: (node) => (node.cfg.a = 9), expected: [1, { c: 1 }] },
	{ change: "a push", make: (node) => node.l.push(3), expected: [1, { c: 1 }, 3] },
	{ change: "an element write", make: (node) => (node.l[0] = 5), expected: [5, { c: 1 }] },
	{ change: "a deep write", make: (node) => (node.l[1].c = 9), expected: [1, { c: 9 }], places: ["at a path of its own"] }
];

for (const { change, make: act, expected, places = ["mounted over a host object", "at a path of its own"] } of ARRAY_CHANGES) {
	for (const at of places) {
		describe(`a reload the run makes keeps ${change} of a module ${at}`, () => {
			it.each(FULL)("$mode/$runtime/$permissions: reloaded by module and by path", async (cfg) => {
				for (const by of ["module", "path"]) {
					const api = await slothlet({
						base: BASE,
						mode: cfg.mode,
						runtime: cfg.runtime,
						silent: true,
						scope: { isolation: "full" },
						...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
						api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
					});
					await api.tree.first;
					const mounted = at === "mounted over a host object";
					const mount = mounted ? "tree.first.hns" : "tree.first.fr";
					if (mounted) api.tree.first.hns = { x: 1 };
					await api.slothlet.api.add(mount, { default: () => 1, l: [1, { c: 1 }], cfg: { a: 1 } }, { id: "M" });
					const key = mount.split(".").pop();
					await api.slothlet.context.run.self({}, async (view) => {
						await view.slothlet.api.add("runOwn", OTHER);
						// The array is read before the change and the reload, whether or not the change writes it.
						expect(view.tree.first[key].l.length).toBe(2);
						act(view.tree.first[key]);
						await view.slothlet.api.reload(by === "module" ? "M" : mount);
						const read = view.tree.first[key].l;
						expect(read.length).toBe(expected.length);
						expect(read[0]).toBe(expected[0]);
						expect(read[1].c).toBe(expected[1].c);
						expect(JSON.stringify(read)).toBe(JSON.stringify(expected));
					});
					await api.slothlet.shutdown();
				}
			});
		});
	}
}

describe("a member a run fixes on an object it made, held from before the run had a tree of its own, reads as a plain one does", () => {
	it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation", async (cfg) => {
		const api = await slothlet({
			base: BASE,
			mode: cfg.mode,
			runtime: cfg.runtime,
			silent: true,
			scope: { isolation: cfg.isolation },
			...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
			api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
		});
		await api.tree.first;
		await api.slothlet.api.add("tree.first.fr", { default: () => 1, l: [1] }, { id: "M" });
		const plain = {};
		Object.defineProperty(plain, "x", { value: 1, configurable: true });
		Object.defineProperty(plain, "x", { configurable: false });
		await api.slothlet.context.run.self({}, async (view) => {
			view.tree.first.fr.m = {};
			const node = view.tree.first.fr.m;
			Object.defineProperty(node, "x", { value: 1, configurable: true });
			await view.slothlet.api.add("runOwn", OTHER);
			Object.defineProperty(node, "x", { configurable: false });
			expect(node.x).toBe(plain.x);
			expect(Object.getOwnPropertyDescriptor(node, "x")).toEqual(Object.getOwnPropertyDescriptor(plain, "x"));
		});
		await api.slothlet.shutdown();
	});
});

describe("a reload the run makes after a deep write leaves the array of a module mounted over a host object filled", () => {
	it.each(FULL)("$mode/$runtime/$permissions: reloaded by module and by path", async (cfg) => {
		for (const by of ["module", "path"]) {
			const api = await slothlet({
				base: BASE,
				mode: cfg.mode,
				runtime: cfg.runtime,
				silent: true,
				scope: { isolation: "full" },
				...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
				api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
			});
			await api.tree.first;
			api.tree.first.hns = { x: 1 };
			await api.slothlet.api.add("tree.first.hns", { default: () => 1, l: [1, { c: 1 }], cfg: { a: 1 } }, { id: "M" });
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				view.tree.first.hns.l[1].c = 9;
				await view.slothlet.api.reload(by === "module" ? "M" : "tree.first.hns");
				const read = view.tree.first.hns.l;
				expect(read.length).toBe(2);
				expect(read[0]).toBe(1);
			});
			await api.slothlet.shutdown();
		}
	});
});

describe("a root member the host fixed as writable, asked read-only by a run with a tree of its own", () => {
	const FIXED = path.join(ROOT, "rootfixed");
	const VALUES = { "a number": () => 1, "an object": () => ({ n: 1 }), "a function": () => () => 1 };
	const answer = (value) => (typeof value === "function" ? value() : typeof value === "object" ? value.n : value);

	beforeAll(() => {
		mkdirSync(FIXED, { recursive: true });
		write("rootfixed/reader.mjs", [
			'import { self } from "@cldmv/slothlet/runtime";',
			"export const read = () => {",
			"	const value = self.held;",
			'	return typeof value === "function" ? value() : typeof value === "object" ? value.n : value;',
			"};"
		]);
	});

	describe.each(Object.keys(VALUES))("holding %s", (kind) => {
		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: the run and a module called in it read it", async (cfg) => {
			const api = await slothlet({
				base: FIXED,
				mode: cfg.mode,
				runtime: cfg.runtime,
				silent: true,
				scope: { isolation: cfg.isolation },
				...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {})
			});
			Object.defineProperty(api, "held", { value: VALUES[kind](), writable: true, enumerable: true, configurable: false });
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				const define = () => Object.defineProperty(view, "held", { writable: false });
				// An object or a function takes no such definition from the run; a number does.
				if (kind === "a number") define();
				else expect(define).toThrow(TypeError);
				expect(answer(view.held)).toBe(1);
				expect(await view.reader.read()).toBe(1);
				expect(answer(Object.getOwnPropertyDescriptor(view, "held").value)).toBe(1);
			});
			expect(answer(api.held)).toBe(1);
			if (kind !== "a number") expect(Object.getOwnPropertyDescriptor(api, "held").writable).toBe(true);
			await api.slothlet.shutdown();
		});
	});
});
