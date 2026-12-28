/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-own-tree-module-change.test.vitest.mjs
 *	@Date: 2026-12-28T02:21:45-08:00 (1798453305)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T02:21:45-08:00 (1798453305)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run with a tree of its own reads a change a module made through its own variable (#1804).
 *
 * @description
 * A module holds an object in its own variable and changes it in a call. A change made before the run is part of what
 * the run starts from; a change made by a call in a run reaches the runs that read it afterwards; a change made by a
 * call outside every run after the run started isn't read by it; what the run itself wrote or deleted stays the run's.
 * Every expected value is one of those four sentences applied to the module's own object.
 *
 * Each row reads through the host's `api` and through another module's `self`, with the module loaded from the base
 * (the object is its default export) and mounted over an object the host wrote (the object is its `box` export, which
 * the instance holds by reference).
 *
 * Fixture (written at run time): `api/data/data.mjs` and `over/hostns.mjs` export the object and the functions that
 * change it; `api/probe/probe.mjs` reads, writes and deletes through `self`; `extra/greet.mjs` is what a run mounts to
 * get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-own-tree-module-change");
const BASE = path.join(ROOT, "api");
const OVER = path.join(ROOT, "over");
const EXTRA = path.join(ROOT, "extra");

/**
 * A module holding one object in its own variable.
 * @param {string} exported - The statement that exports the object.
 * @returns {string} The module's source.
 */
const source = (exported) => `
const raw = { num: 1, nulled: null, obj: { a: 1 }, objRepl: { a: 1 }, gone: 1, nest: { deep: { k: 1 } } };
${exported}
export const ping = () => 1;
export const change = (v) => {
	raw.num = v;
	raw.nulled = { v };
	raw.obj.a = v;
	raw.objRepl = { a: v };
	raw.nest.deep.k = v;
	raw.added = v;
	delete raw.gone;
};
`;

/**
 * What a reader answers for the module's members: a changed primitive, `null` turned object, a member of a held object,
 * a replaced object, a nested one, an added member, a deleted one, and which of the last two are listed.
 * @param {object} ns - The module's node, as the reader sees it.
 * @returns {object} The report.
 */
const report = (ns) => ({
	num: ns.num,
	nulled: ns.nulled === null ? null : ns.nulled.v,
	obj: ns.obj.a,
	objRepl: ns.objRepl.a,
	deep: ns.nest.deep.k,
	added: ns.added,
	gone: ns.gone,
	listed: Object.keys(ns)
		.filter((key) => key === "added" || key === "gone")
		.sort()
});

const PROBE_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
const report = ${report.toString()};
const at = (where) => where.split(".").reduce((node, key) => node[key], self);
export function read(where) {
	return report(at(where));
}
export function num(where) {
	try {
		return at(where).num;
	} catch (error) {
		return error.code;
	}
}
export function write(where) {
	at(where).num = 7;
}
`;

/** The report of the object as the file declares it. */
const START = { num: 1, nulled: null, obj: 1, objRepl: 1, deep: 1, added: undefined, gone: 1, listed: ["gone"] };

/**
 * The report of the object after `change(v)`.
 * @param {number} v - The value written.
 * @returns {object} The report.
 */
const after = (v) => ({ num: v, nulled: v, obj: v, objRepl: v, deep: v, added: v, gone: undefined, listed: ["added"] });

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "probe"), { recursive: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	mkdirSync(OVER, { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(BASE, "data", "data.mjs"), source("export default raw;"));
	writeFileSync(path.join(OVER, "hostns.mjs"), source("export const box = raw;"));
	writeFileSync(path.join(BASE, "probe", "probe.mjs"), PROBE_SOURCE);
	writeFileSync(
		path.join(BASE, "ns", "ns.mjs"),
		[
			"const raw = { nulled: null, num: 1 };",
			"export default raw;",
			"export const ping = () => 1;",
			"export const setRaw = () => {",
			"\traw.nulled = { v: 2 };",
			"\traw.num = 9;",
			"};"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "probe", "user.mjs"),
		['import { self } from "@cldmv/slothlet/runtime";', "export const raw = () => [self.ns.num, self.ns.nulled?.v ?? null];"].join("\n") +
			"\n"
	);
	writeFileSync(path.join(EXTRA, "greet.mjs"), ["export function hi() {", '\treturn "hi";', "}"].join("\n") + "\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const isolation of ["full", "partial"])
			for (const mount of ["own mount", "over a host object"])
				for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, isolation, mount, permissions });

/**
 * A gate the test opens.
 * @returns {{wait: Promise<void>, open: function(): void}} The gate.
 */
const gate = () => {
	let open;
	const wait = new Promise((resolve) => {
		open = resolve;
	});
	return { wait, open };
};

describe.each(CONFIGS)(
	"a module's own change in a run with a tree of its own — $mode / $runtime / $isolation / $mount / permissions $permissions",
	({ mode, runtime, isolation, mount, permissions }) => {
		const name = mount === "own mount" ? "data" : "hostns";
		const where = mount === "own mount" ? "data" : "hostns.box";
		/** @returns {object} The node of the module's object, through the host's `api`. */
		const node = () => (mount === "own mount" ? api.data : api.hostns.box);
		let api;
		let mounts = 0;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture with the files the rows read loaded.
		 * @param {object[]} [rules] - Permission rules.
		 * @returns {Promise<void>}
		 */
		async function load(rules = []) {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation },
				...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules } } : {})
			});
			if (name === "hostns") {
				api.hostns = { keep: 1 };
				await api.slothlet.api.add("hostns", OVER);
			}
			await api[name].ping();
			await api.probe.num(where);
		}

		/**
		 * Open a run.
		 * @param {function(): *} fn - The run.
		 * @returns {Promise<*>} What the run answered.
		 */
		const run = (fn) => api.slothlet.context.run({}, fn);

		/**
		 * Give the calling run a tree of its own.
		 * @returns {Promise<void>}
		 */
		const ownTree = async () => {
			const id = "extra" + mounts++;
			await api.slothlet.api.add(id, EXTRA, { id });
		};

		/**
		 * What the host's `api` and another module's `self` answer.
		 * @returns {Promise<{api: object, self: object}>} Both reports.
		 */
		const read = async () => ({ api: report(node()), self: await api.probe.read(where) });

		/**
		 * The same report from both readers.
		 * @param {object} values - The report.
		 * @returns {{api: object, self: object}} Both.
		 */
		const both = (values) => ({ api: values, self: values });

		it("a change made before the run", async () => {
			await load();
			await api[name].change(9);
			const seen = await run(async () => {
				await ownTree();
				return read();
			});
			expect(seen).toEqual(both(after(9)));
		});

		it("a change made in the run, nothing read before it", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				await api[name].change(9);
				return read();
			});
			expect(seen).toEqual(both(after(9)));
		});

		it("a change made in the run, the members read before it", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				const first = await read();
				await api[name].change(9);
				return { first, then: await read() };
			});
			expect(seen).toEqual({ first: both(START), then: both(after(9)) });
		});

		it("a change made in the outer run while a nested run is open", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				const opened = gate();
				const changed = gate();
				const nested = run(async () => {
					const first = await read();
					opened.open();
					await changed.wait;
					return { first, then: await read() };
				});
				await opened.wait;
				await api[name].change(9);
				changed.open();
				return { nested: await nested, outer: await read() };
			});
			expect(seen).toEqual({ nested: { first: both(START), then: both(after(9)) }, outer: both(after(9)) });
		});

		it("a change made in the outer run before the nested run opens", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				await api[name].change(9);
				return run(read);
			});
			expect(seen).toEqual(both(after(9)));
		});

		it("a change made from outside while the run is open", async () => {
			await load();
			const opened = gate();
			const changed = gate();
			const open = run(async () => {
				await ownTree();
				opened.open();
				await changed.wait;
				return read();
			});
			await opened.wait;
			await api[name].change(9);
			changed.open();
			expect(await open).toEqual(both(START));
		});

		it("a change made in the run, then one from outside", async () => {
			await load();
			const opened = gate();
			const changed = gate();
			const open = run(async () => {
				await ownTree();
				await api[name].change(9);
				opened.open();
				await changed.wait;
				return read();
			});
			await opened.wait;
			await api[name].change(5);
			changed.open();
			expect(await open).toEqual(both(after(9)));
		});

		it("a member the run wrote through api stays the run's", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				node().num = 7;
				await api[name].change(9);
				return [node().num, await api.probe.num(where)];
			});
			expect(seen).toEqual([7, 7]);
		});

		it.runIf(isolation === "full")("a member the run wrote through self stays the run's", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				await api.probe.write(where);
				await api[name].change(9);
				return read();
			});
			expect(seen).toEqual(both({ ...after(9), num: 7 }));
		});

		it("a member the run deleted stays deleted in the run", async () => {
			await load();
			const seen = await run(async () => {
				await ownTree();
				delete node().num;
				await api[name].change(9);
				return [node().num, await api.probe.num(where)];
			});
			expect(seen).toEqual([undefined, undefined]);
		});

		it.runIf(permissions === "on")("a member the reader is denied stays denied after the change", async () => {
			await load([{ caller: "probe.**", target: `${where}.num`, effect: "deny" }]);
			const seen = await run(async () => {
				await ownTree();
				await api[name].change(9);
				return api.probe.num(where);
			});
			expect(seen).toBe("PERMISSION_DENIED");
		});

		describe.each([
			{ reader: true, caller: false },
			{ reader: true, caller: true },
			{ reader: false, caller: true }
		])("two runs open, the reading run has its own tree: $reader, the calling run: $caller", ({ reader, caller }) => {
			it("reads the change a call in the other run made", async () => {
				await load();
				const opened = gate();
				const changed = gate();
				const reading = run(async () => {
					if (reader) await ownTree();
					const first = await read();
					opened.open();
					await changed.wait;
					return { first, then: await read() };
				});
				await opened.wait;
				await run(async () => {
					if (caller) await ownTree();
					await api[name].change(9);
				});
				changed.open();
				expect(await reading).toEqual({ first: both(START), then: both(after(9)) });
			});
		});
	}
);

describe.each(CONFIGS.filter((config) => config.mount === "own mount"))(
	"the example of #1804 — $mode / $runtime / $isolation / permissions $permissions",
	({ mode, runtime, isolation, permissions }) => {
		let api;
		let mounts = 0;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture with the file loaded.
		 * @returns {Promise<void>}
		 */
		async function load() {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation },
				...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			await api.ns.ping();
			await api.probe.user.raw();
		}

		/**
		 * Mount a module in the calling run and read the two members, through `self` and through `api`.
		 * @param {function(): Promise<void>} [then] - What the run does after the mount.
		 * @returns {Promise<{self: Array, api: Array}>} What both read.
		 */
		async function inOwnTree(then = async () => {}) {
			const id = "extra" + mounts++;
			await api.slothlet.api.add(id, EXTRA, { id });
			await then();
			return { self: await api.probe.user.raw(), api: [api.ns.num, api.ns.nulled?.v ?? null] };
		}

		it("setRaw() called before the run", async () => {
			await load();
			await api.ns.setRaw();
			const seen = await api.slothlet.context.run({}, () => inOwnTree());
			expect(seen).toEqual({ self: [9, 2], api: [9, 2] });
		});

		it("setRaw() called in the run", async () => {
			await load();
			const seen = await api.slothlet.context.run({}, () => inOwnTree(() => api.ns.setRaw()));
			expect(seen).toEqual({ self: [9, 2], api: [9, 2] });
		});

		it("setRaw() called from outside after the run started", async () => {
			await load();
			const opened = gate();
			const changed = gate();
			const open = api.slothlet.context.run({}, () =>
				inOwnTree(async () => {
					opened.open();
					await changed.wait;
				})
			);
			await opened.wait;
			await api.ns.setRaw();
			changed.open();
			expect(await open).toEqual({ self: [1, null], api: [1, null] });
		});
	}
);
