/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-reload-keeps-values.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload a run makes keeps what a module exports: a value that is no namespace (an array, a class
 * instance, a built-in) stays that value, and what the run wrote into one is the run's alone. Each value is read and
 * written beside a plain value of the same shape, which gives the expected answer, and the instance outside the run
 * reads what it read before.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`; `other/leaf.mjs` is the folder a run
 * adds to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-self-reload-values");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	writeFileSync(path.join(BASE, "tree", "first", "a.mjs"), "export const a = 1;\n");
	writeFileSync(path.join(OTHER, "leaf.mjs"), "export const leaf = () => 1;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** A class whose instances hold data of their own and inherit a method. */
class Service {
	n = 1;
	o = { a: 1 };
	get() {
		return this.n;
	}
}

/**
 * The module's export, fresh for every instance.
 * @returns {object} The export.
 */
function content() {
	const accessors = {
		x: 1,
		get twice() {
			return this.x * 2;
		}
	};
	Object.defineProperty(accessors, "hidden", { value: 3, writable: true, configurable: true });
	return {
		default: () => 1,
		list: [1, { c: 1 }],
		nest: [
			[1, 2],
			[3, [4]]
		],
		items: [new Service()],
		inst: new Service(),
		deep: { inst: new Service() },
		map: new Map([["k", 1]]),
		set: new Set([1]),
		date: new Date(0),
		bytes: new Uint8Array([1, 2]),
		accessors,
		frozen: Object.freeze({ x: 1 })
	};
}

/**
 * What a service answers.
 * @param {Service} value - The service, or a run's view of it.
 * @returns {Array<*>} Its data, its method's answer and whether it still is one.
 */
const service = (value) => [value.n, value.o.a, value.get(), value instanceof Service];

const READ = {
	list: (m) => [Array.isArray(m.list), m.list.length, m.list[0], m.list[1].c],
	nest: (m) => [m.nest.length, m.nest[0].length, m.nest[0][2], m.nest[1][1].length, m.nest[1][1][0]],
	items: (m) => [m.items.length, ...service(m.items[0])],
	inst: (m) => service(m.inst),
	deep: (m) => service(m.deep.inst),
	map: (m) => [m.map instanceof Map, m.map.size, m.map.get("k")],
	set: (m) => [m.set instanceof Set, m.set.size, m.set.has(2)],
	date: (m) => [m.date instanceof Date, m.date.getTime()],
	bytes: (m) => [m.bytes instanceof Uint8Array, m.bytes.length, m.bytes[0]],
	accessors: (m) => [m.accessors.x, m.accessors.twice, m.accessors.hidden, Object.keys(m.accessors)],
	frozen: (m) => [m.frozen.x, Object.isFrozen(m.frozen)]
};

const WRITES = [
	["list", "a deep write", (m) => (m.list[1].c = 9)],
	["list", "a deletion below an element", (m) => delete m.list[1].c],
	["nest", "a push onto a nested array", (m) => m.nest[0].push(9)],
	["nest", "a write two arrays down", (m) => (m.nest[1][1][0] = 9)],
	["items", "a write on an instance in an array", (m) => (m.items[0].n = 9)],
	["inst", "a write on an instance", (m) => (m.inst.n = 9)],
	["deep", "a write on an instance in an object", (m) => (m.deep.inst.n = 9)],
	["map", "a set", (m) => m.map.set("k", 9)],
	["set", "an add", (m) => m.set.add(2)],
	["date", "a setTime", (m) => m.date.setTime(9)],
	["bytes", "a byte write", (m) => (m.bytes[0] = 9)],
	["accessors", "a write", (m) => (m.accessors.x = 9)]
];

/**
 * The writes a config's rows make. In lazy mode, a module at a path of its own drops a write on a class instance, or a
 * deletion below an array element, at a reload, unless partial isolation shares the module's data with a run that has no
 * tree of its own; the other runs leave those out (#2393). A write below an instance (`inst.o.a`, `items[0].o.a`) is
 * not covered in this file.
 * @param {{mode: string, isolation: string}} cfg - The row's config.
 * @param {string} place - Where the module mounts.
 * @param {boolean} own - Whether the run has a tree of its own before the write.
 * @returns {Array<Array<*>>} The writes.
 */
function writesFor(cfg, place, own) {
	if (cfg.mode !== "lazy" || place !== "at a path of its own" || (cfg.isolation === "partial" && !own)) return WRITES;
	return WRITES.filter(([name, label]) => !["items", "inst", "deep"].includes(name) && label !== "a deletion below an element");
}

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, isolation });

/**
 * Mount the export, run `body` in a run, and hand back the instance to read afterwards.
 * @param {{mode: string, runtime: string, isolation: string}} cfg - The row's config.
 * @param {"over a host object"|"at a path of its own"} place - Where the module mounts.
 * @param {(view: object, mounted: () => object, reload: () => Promise<void>) => Promise<void>} body - The run.
 * @returns {Promise<object>} What the instance reads at the mount after the run; its `end` shuts the instance down.
 */
async function inRun(cfg, place, body) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	const at = place === "over a host object" ? "hns" : "fr";
	if (at === "hns") api.tree.first.hns = { x: 1 };
	await api.slothlet.api.add(`tree.first.${at}`, content(), { id: "M" });
	await api.slothlet.context.run.self({}, async (view) => {
		let times = 0;
		await body(
			view,
			() => view.tree.first[at],
			async () => {
				await view.slothlet.api.reload(times++ % 2 === 0 ? "M" : `tree.first.${at}`);
				await view.tree.first[at];
			}
		);
	});
	const instance = await api.tree.first[at];
	return { instance, end: () => api.slothlet.shutdown() };
}

const PLACES = ["over a host object", "at a path of its own"];

describe.each(CONFIGS)("$mode/$runtime/$isolation: a reload a run makes", (cfg) => {
	describe.each(PLACES)("of a module %s", (place) => {
		it.each(Object.keys(READ))("keeps %s as it was, at one reload and at two", async (name) => {
			const expected = READ[name](content());
			const { instance, end } = await inRun(cfg, place, async (view, mounted, reload) => {
				await view.slothlet.api.add("runOwn", OTHER);
				await reload();
				expect(READ[name](mounted())).toEqual(expected);
				await reload();
				expect(READ[name](mounted())).toEqual(expected);
			});
			expect(READ[name](instance)).toEqual(expected);
			await end();
		});

		describe.each([true, false])("with a tree of the run's own before the write: %s", (own) => {
			it.each(writesFor(cfg, place, own))("keeps %s after %s, in the run alone when it is isolated", async (name, _label, change) => {
				const plain = content();
				change(plain);
				const expected = READ[name](plain);
				const before = READ[name](content());
				const { instance, end } = await inRun(cfg, place, async (view, mounted, reload) => {
					if (own) await view.slothlet.api.add("runOwn", OTHER);
					change(mounted());
					await reload();
					expect(READ[name](mounted())).toEqual(expected);
					await reload();
					expect(READ[name](mounted())).toEqual(expected);
				});
				// Partial isolation shares the module's data with a run that has no tree of its own, so its write is the instance's.
				expect(READ[name](instance)).toEqual(cfg.isolation === "partial" && !own ? expected : before);
				await end();
			});
		});
	});
});
