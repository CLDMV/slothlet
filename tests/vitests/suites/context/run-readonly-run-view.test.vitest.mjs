/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-run-view.test.vitest.mjs
 *	@Date: 2026-12-18T13:16:19-08:00 (1797628579)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:25:59-08:00 (1797722759)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through a run's `self` is refused — or taken — by what the run's own record
 * holds the member with, before the instance decides (#1493).
 *
 * @description
 * The refusal of a strict-mode assignment to a read-only member of `self` is decided the way plain
 * JavaScript decides it, from the view the write goes through: what the run's own record holds the
 * member with answers first, and the instance decides only for a member the record has nothing for.
 *
 * A member the run made writable again takes the write whatever the instance holds: the host makes
 * `api.w` (or `api.ns.x`) read-only but configurable, module code inside the flow defines it
 * `{ writable: true }` on `self`, and the assignment then succeeds — the run reads the new value,
 * and the instance keeps the member as it holds it. A member the run itself defines read-only, or as
 * an accessor with no setter, refuses the assignment with a TypeError in every flow, as it does
 * outside one: the run keeps reading what it defined, and the instance never holds the member. The
 * instance is untouched afterwards in every case.
 *
 * The record answers for the member across every change the run made to it: a definition after an
 * unlock that names no writability of its own (`{ value: 5 }`, `{ enumerable: false }`) keeps the
 * unlock, one that names an accessor decides by its setter, and a member the run defined read-only on
 * a namespace only the run wrote refuses the same way. The record decides on a node the instance
 * closed mid-run too, where the node's write rules are the run-start snapshot's, both ways: an unlock
 * takes the write there, a record-held read-only member refuses it.
 *
 * The read path answers the same way a plain object does across the changes: the descriptor of a member
 * the run set and then defined read-only keeps the set's value and enumerability, a definition over a
 * member a deletion left gone makes it read-only anew, and a definition naming an accessor ends the
 * value the next definition keeps.
 *
 * Fixture (written at run time): one module holding `w`, `x` and `ns` (with `ns.x`), with probe
 * leaves defining a member on `self`, assigning to it, deleting it, reading it back and reading its
 * descriptor and listing.
 *
 * @module tests/vitests/suites/context/run-readonly-run-view
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "run-readonly-run-view");
const BASE = path.join(ROOT, "api");

const CONFIGS = getMatrixConfigs({ hook: { enabled: true } });

/**
 * The flows a write inside a run can take: a run, a full-isolation scope, a run nested in a run, and
 * a full-isolation scope nested in a run.
 * @type {Record<string, function(object, Function): Promise<*>>}
 */
const FLOWS = {
	run: (api, fn) => api.slothlet.context.run({}, fn),
	fullScope: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }),
	runInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, fn)),
	fullInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn }))
};

/** The member paths the rows write at, root and namespace. */
const ROOT_PATH = ["w"];
const NS_PATH = ["ns", "x"];

/**
 * Define a member on `self` inside a flow, then assign to it: the definition and the assignment both
 * run as module code of the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {object} descriptor - The definition module code makes.
 * @param {*} value - The value assigned.
 * @returns {Promise<{defined: string, outcome: string, seen: *}>} What the flow made.
 */
const defineAndWrite = (flow, api, path, descriptor, value, preDescriptor) =>
	flow(api, async () => {
		if (preDescriptor !== undefined) await api.m.def(path, preDescriptor);
		const defined = await api.m.def(path, descriptor);
		const wrote = await api.m.set(path, value);
		return { defined, outcome: wrote.outcome, seen: wrote.seen };
	});

/**
 * Set a member on `self` inside a flow, define it naming no value, then assign to it: the set, the definition and
 * the assignment all run as module code of the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {*} initial - The value the set makes.
 * @param {object} descriptor - The definition module code makes.
 * @param {*} value - The value assigned.
 * @returns {Promise<{seeded: string, defined: string, outcome: string, seen: *}>} What the flow made.
 */
const setThenDefineThenWrite = (flow, api, path, initial, descriptor, value) =>
	flow(api, async () => {
		const seeded = await api.m.set(path, initial);
		const defined = await api.m.def(path, descriptor);
		const wrote = await api.m.set(path, value);
		return { seeded: seeded.outcome, defined, outcome: wrote.outcome, seen: wrote.seen };
	});

/**
 * Define a member on `self` inside a flow, then read it: the definition and the read both run as module code of
 * the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {object} descriptor - The definition module code makes.
 * @returns {Promise<{defined: string, seen: *}>} What the flow made.
 */
const defineThenRead = (flow, api, path, descriptor) =>
	flow(api, async () => {
		const defined = await api.m.def(path, descriptor);
		return { defined, seen: await api.m.read(path) };
	});

/**
 * Set a member on `self` inside a flow, define it naming no value, then read the descriptor the view reports
 * for it and whether `Object.keys` lists it: every step runs as module code of the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {*} initial - The value the set makes.
 * @param {object} descriptor - The definition module code makes.
 * @returns {Promise<{seeded: string, defined: string, descriptor: object, listed: boolean}>} What the flow made.
 */
const setDefineThenDescribe = (flow, api, path, initial, descriptor) =>
	flow(api, async () => {
		const seeded = await api.m.set(path, initial);
		const defined = await api.m.def(path, descriptor);
		return { seeded: seeded.outcome, defined, descriptor: await api.m.desc(path), listed: await api.m.listed(path) };
	});

/**
 * Delete a member of `self` inside a flow, define it anew naming no writability, then assign to it and read
 * whether `Object.keys` lists it: every step runs as module code of the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {object} descriptor - The definition module code makes.
 * @param {*} value - The value assigned.
 * @returns {Promise<{removed: string, defined: string, outcome: string, seen: *, listed: boolean}>} What the flow made.
 */
const deleteDefineThenWrite = (flow, api, path, descriptor, value) =>
	flow(api, async () => {
		const removed = await api.m.del(path);
		const defined = await api.m.def(path, descriptor);
		const wrote = await api.m.set(path, value);
		return { removed: removed.outcome, defined, outcome: wrote.outcome, seen: wrote.seen, listed: await api.m.listed(path) };
	});

/**
 * Set a member on `self` inside a flow, define it an accessor, then define it a data member naming no value,
 * and read it back: every step runs as module code of the flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @returns {Promise<{seeded: string, accessor: string, defined: string, seen: *}>} What the flow made.
 */
const setAccessorDefineThenRead = (flow, api, path) =>
	flow(api, async () => {
		const seeded = await api.m.set(path, 5);
		const accessor = await api.m.def(path, { get: () => 7, configurable: true, enumerable: true });
		const defined = await api.m.def(path, { writable: false });
		return { seeded: seeded.outcome, accessor, defined, seen: await api.m.read(path) };
	});

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "m.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"/** The module's own members of `self`: `w`, `x` and `ns` with `ns.x`, all primitives. */",
			"export function seed() {",
			"\tself.w = 1;",
			"\tself.x = 1;",
			"\tself.ns = { x: 1 };",
			"\treturn true;",
			"}",
			"function walk(base, parts) {",
			"\tlet at = base;",
			"\tfor (const key of parts.slice(0, -1)) at = at[key];",
			"\treturn at;",
			"}",
			"/** A definition module code makes on `self` at `parts`, with what it answered. */",
			"export function def(parts, descriptor) {",
			"\ttry {",
			"\t\tObject.defineProperty(walk(self, parts), parts[parts.length - 1], descriptor);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A strict-mode assignment to the member of `self` at `parts`, with the outcome and what it reads back. */",
			"export function set(parts, value) {",
			"\ttry {",
			"\t\twalk(self, parts)[parts[parts.length - 1]] = value;",
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}",
			"/** What `self` reads at `parts`. */",
			"export function read(parts) {",
			"\tlet at = self;",
			"\tfor (const key of parts) at = at?.[key];",
			"\treturn at;",
			"}",
			"/** The descriptor the member of `self` at `parts` holds, with the accessor halves named. */",
			"export function desc(parts) {",
			"\ttry {",
			"\t\tconst d = Object.getOwnPropertyDescriptor(walk(self, parts), parts[parts.length - 1]);",
			"\t\treturn d === undefined",
			"\t\t\t? null",
			"\t\t\t: {",
			"\t\t\t\t\tvalue: d.value,",
			"\t\t\t\t\twritable: d.writable,",
			"\t\t\t\t\tenumerable: d.enumerable,",
			"\t\t\t\t\tconfigurable: d.configurable,",
			'\t\t\t\t\thasGet: "get" in d,',
			'\t\t\t\t\thasSet: "set" in d',
			"\t\t\t  };",
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** Whether Object.keys of the holder of the member at `parts` lists the member. */",
			"export function listed(parts) {",
			"\ttry {",
			"\t\treturn Object.keys(walk(self, parts)).includes(parts[parts.length - 1]);",
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A strict-mode deletion of the member of `self` at `parts`, with the outcome and what it reads back. */",
			"export function del(parts) {",
			"\ttry {",
			"\t\tdelete walk(self, parts)[parts[parts.length - 1]];",
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("Context > a member the run made writable again takes the write (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		// The host makes `w` and `ns.x` read-only, the way it does: still configurable, so a run's own
		// definition of them can answer as writable without the instance changing.
		Object.defineProperty(api, "w", { writable: false });
		Object.defineProperty(api.ns, "x", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])("in a run, the run's definition of the %s member makes the assignment succeed", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.run, api, memberPath, { writable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])("in a full scope, the run's definition of the %s member makes the assignment succeed", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.fullScope, api, memberPath, { writable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])("in a run nested in a run, the run's definition of the %s member makes the assignment succeed", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.runInRun, api, memberPath, { writable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])("in a full scope nested in a run, the run's definition of the %s member makes the assignment succeed", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.fullInRun, api, memberPath, { writable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it("the instance keeps the members as it holds them after the taken writes", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
		expect(api.ns.x).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api.ns, "x")?.writable).toBe(false);
	});
});

describe.each(CONFIGS)("Context > a member the run defines read-only refuses a write (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([
		["root", ["r"]],
		["namespace", ["ns", "r"]]
	])("in a run, the assignment to the %s member the run defined read-only throws a TypeError", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.run, api, memberPath, { value: 1, writable: false, configurable: true, enumerable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it.each([
		["root", ["r"]],
		["namespace", ["ns", "r"]]
	])("in a full scope, the assignment to the %s member the run defined read-only throws a TypeError", async (label, memberPath) => {
		const made = await defineAndWrite(
			FLOWS.fullScope,
			api,
			memberPath,
			{ value: 1, writable: false, configurable: true, enumerable: true },
			9
		);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it.each([
		["root", ["r"]],
		["namespace", ["ns", "r"]]
	])(
		"in a run nested in a run, the assignment to the %s member the run defined read-only throws a TypeError",
		async (label, memberPath) => {
			const made = await defineAndWrite(
				FLOWS.runInRun,
				api,
				memberPath,
				{ value: 1, writable: false, configurable: true, enumerable: true },
				9
			);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(1);
		}
	);

	it.each([
		["root", ["r"]],
		["namespace", ["ns", "r"]]
	])(
		"in a full scope nested in a run, the assignment to the %s member the run defined read-only throws a TypeError",
		async (label, memberPath) => {
			const made = await defineAndWrite(
				FLOWS.fullInRun,
				api,
				memberPath,
				{ value: 1, writable: false, configurable: true, enumerable: true },
				9
			);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(1);
		}
	);

	it("the instance holds none of the members the run defined read-only", async () => {
		expect(api.r).toBeUndefined();
		expect(api.ns.r).toBeUndefined();
	});
});

describe.each(CONFIGS)("Context > a getter-only accessor the run defines refuses a write (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([
		["root", ["g"]],
		["namespace", ["ns", "g"]]
	])("in a run, the assignment to the %s accessor the run defined getter-only throws a TypeError", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.run, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(7);
	});

	it.each([
		["root", ["g"]],
		["namespace", ["ns", "g"]]
	])("in a full scope, the assignment to the %s accessor the run defined getter-only throws a TypeError", async (label, memberPath) => {
		const made = await defineAndWrite(FLOWS.fullScope, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(7);
	});

	it.each([
		["root", ["g"]],
		["namespace", ["ns", "g"]]
	])(
		"in a run nested in a run, the assignment to the %s accessor the run defined getter-only throws a TypeError",
		async (label, memberPath) => {
			const made = await defineAndWrite(FLOWS.runInRun, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);

	it.each([
		["root", ["g"]],
		["namespace", ["ns", "g"]]
	])(
		"in a full scope nested in a run, the assignment to the %s accessor the run defined getter-only throws a TypeError",
		async (label, memberPath) => {
			const made = await defineAndWrite(FLOWS.fullInRun, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);

	it("the instance holds none of the accessors the run defined", async () => {
		expect(api.g).toBeUndefined();
		expect(api.ns.g).toBeUndefined();
	});
});

describe.each(CONFIGS)("Context > a definition naming no writability keeps what the run unlocked (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "w", { writable: false });
		Object.defineProperty(api.ns, "x", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	// A definition that names no `writable` and no accessor half leaves the member's writability as the
	// run's unlock left it, so the write still takes, as it does on a plain object.
	it.each([
		["root", ROOT_PATH, "a value", { value: 5 }],
		["root", ROOT_PATH, "an attribute", { enumerable: false }],
		["namespace", NS_PATH, "a value", { value: 5 }],
		["namespace", NS_PATH, "an attribute", { enumerable: false }]
	])(
		"in a run, a definition with %s only after the unlock of the %s member keeps the write",
		async (_shape, memberPath, _variant, descriptor) => {
			const made = await defineAndWrite(FLOWS.run, api, memberPath, descriptor, 9, { writable: true });
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([
		["root", ROOT_PATH, "a value", { value: 5 }],
		["root", ROOT_PATH, "an attribute", { enumerable: false }],
		["namespace", NS_PATH, "a value", { value: 5 }],
		["namespace", NS_PATH, "an attribute", { enumerable: false }]
	])(
		"in a full scope, a definition with %s only after the unlock of the %s member keeps the write",
		async (_shape, memberPath, _variant, descriptor) => {
			const made = await defineAndWrite(FLOWS.fullScope, api, memberPath, descriptor, 9, { writable: true });
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([
		["root", ROOT_PATH, "a value", { value: 5 }],
		["root", ROOT_PATH, "an attribute", { enumerable: false }],
		["namespace", NS_PATH, "a value", { value: 5 }],
		["namespace", NS_PATH, "an attribute", { enumerable: false }]
	])(
		"in a run nested in a run, a definition with %s only after the unlock of the %s member keeps the write",
		async (_shape, memberPath, _variant, descriptor) => {
			const made = await defineAndWrite(FLOWS.runInRun, api, memberPath, descriptor, 9, { writable: true });
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([
		["root", ROOT_PATH, "a value", { value: 5 }],
		["root", ROOT_PATH, "an attribute", { enumerable: false }],
		["namespace", NS_PATH, "a value", { value: 5 }],
		["namespace", NS_PATH, "an attribute", { enumerable: false }]
	])(
		"in a full scope nested in a run, a definition with %s only after the unlock of the %s member keeps the write",
		async (_shape, memberPath, _variant, descriptor) => {
			const made = await defineAndWrite(FLOWS.fullInRun, api, memberPath, descriptor, 9, { writable: true });
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it("the instance keeps the members as it holds them after the taken writes", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
		expect(api.ns.x).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api.ns, "x")?.writable).toBe(false);
	});
});

describe.each(CONFIGS)("Context > an accessor the run defines after an unlock refuses the write again (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "w", { writable: false });
		Object.defineProperty(api.ns, "x", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])(
		"in a run, the assignment to the %s member the run made getter-only after unlocking throws a TypeError",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.run, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9, {
				writable: true
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])(
		"in a full scope, the assignment to the %s member the run made getter-only after unlocking throws a TypeError",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.fullScope, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9, {
				writable: true
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])(
		"in a run nested in a run, the assignment to the %s member the run made getter-only after unlocking throws a TypeError",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.runInRun, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9, {
				writable: true
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);

	it.each([
		["root", ROOT_PATH],
		["namespace", NS_PATH]
	])(
		"in a full scope nested in a run, the assignment to the %s member the run made getter-only after unlocking throws a TypeError",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.fullInRun, api, memberPath, { get: () => 7, configurable: true, enumerable: true }, 9, {
				writable: true
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
		}
	);
});

describe.each(CONFIGS)(
	"Context > the record decides a write on a node the instance closed during the run (#1493) — $name",
	({ config }) => {
		// Each row opens its own instance: the row closes the namespace mid-run, and a namespace left closed
		// would take the next row's definition from the closed node, not from the run's record.
		const withApi = async (fn) => {
			const api = await slothlet({ ...config, base: BASE, silent: true });
			try {
				await api.m.seed();
				return await fn(api);
			} finally {
				await api.slothlet.shutdown();
			}
		};

		// The instance closed the node mid-run, so its write rules are the run-start snapshot's; the run's own
		// record still decides the write first, as it does while the node is open.
		it.each(["run", "fullScope", "runInRun", "fullInRun"])(
			"in %s, the assignment to a member the run defined read-only on the closed node throws a TypeError",
			async (flowName) => {
				const made = await withApi((api) =>
					FLOWS[flowName](api, async () => {
						Object.freeze(api.ns);
						const defined = await api.m.def(["ns", "r"], { value: 1, writable: false, configurable: true, enumerable: true });
						const wrote = await api.m.set(["ns", "r"], 9);
						return { defined, outcome: wrote.outcome, seen: wrote.seen };
					})
				);
				expect(made.defined).toBe("ok");
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(1);
			}
		);

		it.each(["run", "fullScope", "runInRun", "fullInRun"])(
			"in %s, the assignment to a member the run made writable on the closed node takes the write",
			async (flowName) => {
				const made = await withApi((api) =>
					FLOWS[flowName](api, async () => {
						Object.defineProperty(api.ns, "x", { writable: false });
						Object.freeze(api.ns);
						const defined = await api.m.def(["ns", "x"], { writable: true });
						const wrote = await api.m.set(["ns", "x"], 9);
						return { defined, outcome: wrote.outcome, seen: wrote.seen };
					})
				);
				expect(made.defined).toBe("ok");
				expect(made.outcome).toBe("ok");
				expect(made.seen).toBe(9);
			}
		);
	}
);

describe.each(CONFIGS)(
	"Context > a member of a namespace only the run wrote refuses a write the record refuses (#1493) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it.each(["run", "fullScope", "runInRun", "fullInRun"])(
			"in %s, the assignment to a member the run defined read-only on its own namespace throws a TypeError",
			async (flowName) => {
				const made = await FLOWS[flowName](api, async () => {
					await api.m.set(["own"], {});
					const defined = await api.m.def(["own", "r"], { value: 1, writable: false, configurable: true, enumerable: true });
					const wrote = await api.m.set(["own", "r"], 9);
					return { defined, outcome: wrote.outcome, seen: wrote.seen };
				});
				expect(made.defined).toBe("ok");
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(1);
			}
		);
	}
);

describe.each(CONFIGS)("Context > a member the run defines naming no writability refuses a write (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	// Plain JavaScript: a definition that names no `writable` on a member that does not exist yet makes it
	// read-only, so the assignment after it refuses with a TypeError, and the member reads the value the
	// definition gave. The record's every change for the member is then a definition that names no writability
	// of its own, and the member was not the content's to begin with.
	it.each(
		["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
			[flowName, "root", ["n"]],
			[flowName, "namespace", ["ns", "n"]]
		])
	)(
		"in the %s flow, the assignment to the %s member the run defined with a value only throws a TypeError",
		async (flowName, _shape, memberPath) => {
			const made = await defineAndWrite(FLOWS[flowName], api, memberPath, { value: 1, configurable: true, enumerable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(1);
		}
	);

	// The same definition on a member the content held when the run started keeps the member's writability, so
	// the assignment still takes, as it does on a plain object.
	it.each(
		["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
			[flowName, "root", ["x"]],
			[flowName, "namespace", ["ns", "x"]]
		])
	)(
		"in the %s flow, the assignment to the %s member the run defined with an attribute only takes the write",
		async (flowName, _shape, memberPath) => {
			const made = await defineAndWrite(FLOWS[flowName], api, memberPath, { enumerable: false }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it("the instance holds none of the members the run defined", async () => {
		expect(api.n).toBeUndefined();
		expect(api.ns.n).toBeUndefined();
		expect(api.x).toBe(1);
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a definition naming no value keeps the value the member reads (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	// Plain JavaScript: a definition that names no `value` keeps the member's value, so a member the run set
	// reads what the set made it, and the assignment the definition made read-only refuses with a TypeError.
	it.each(
		["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
			[flowName, "root", ["w"]],
			[flowName, "namespace", ["ns", "x"]]
		])
	)(
		"in the %s flow, the %s member the run set and then defined without a value reads the set's value",
		async (flowName, _shape, memberPath) => {
			const made = await setThenDefineThenWrite(FLOWS[flowName], api, memberPath, 5, { writable: false }, 9);
			expect(made.seeded).toBe("ok");
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(5);
		}
	);

	// The same definition naming an attribute only keeps the value and the writability, so the next assignment
	// takes, as it does on a plain object.
	it.each(
		["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
			[flowName, "root", ["w"]],
			[flowName, "namespace", ["ns", "x"]]
		])
	)(
		"in the %s flow, the %s member the run set and then defined with an attribute only keeps the set's value and takes the next write",
		async (flowName, _shape, memberPath) => {
			const made = await setThenDefineThenWrite(FLOWS[flowName], api, memberPath, 5, { enumerable: false }, 9);
			expect(made.seeded).toBe("ok");
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	// A definition that names no value on a member the content held keeps the content's value too.
	it.each(
		["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
			[flowName, "root", ["x"]],
			[flowName, "namespace", ["ns", "x"]]
		])
	)(
		"in the %s flow, the %s member the node held and the run defined without a value reads the node's value",
		async (flowName, _shape, memberPath) => {
			const made = await defineThenRead(FLOWS[flowName], api, memberPath, { writable: false });
			expect(made.defined).toBe("ok");
			expect(made.seen).toBe(1);
		}
	);

	it("the instance keeps the members as it holds them after the definitions", async () => {
		expect(api.w).toBe(1);
		expect(api.x).toBe(1);
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)(
	"Context > a member the run set and then defined read-only holds its value and enumerability in the descriptor (#1493) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		// Plain JavaScript: the set made the member { value: 5, writable: true, enumerable: true, configurable: true },
		// and the definition naming `writable: false` only overlays the writability, so the descriptor reads
		// { value: 5, writable: false, enumerable: true, configurable: true } and Object.keys lists the member.
		it.each(
			["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
				[flowName, "root", ["w"]],
				[flowName, "namespace", ["ns", "x"]]
			])
		)(
			"in the %s flow, the descriptor of the %s member the run set and then defined without a value keeps the set's value and enumerability",
			async (flowName, _shape, memberPath) => {
				const made = await setDefineThenDescribe(FLOWS[flowName], api, memberPath, 5, { writable: false });
				expect(made.seeded).toBe("ok");
				expect(made.defined).toBe("ok");
				expect(made.descriptor).toEqual({ value: 5, writable: false, enumerable: true, configurable: true, hasGet: false, hasSet: false });
				expect(made.listed).toBe(true);
			}
		);
	}
);

describe.each(CONFIGS)(
	"Context > a definition over a member a deletion left gone makes it read-only anew (#1493) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		// Plain JavaScript: the deletion left the member gone, so the definition naming no `writable` made it
		// anew, and a definition that names no `writable` on a member that does not exist makes it read-only:
		// the assignment refuses with a TypeError, the member reads the definition's value, and Object.keys
		// does not list it.
		it.each(
			["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
				[flowName, "root", ["w"]],
				[flowName, "namespace", ["ns", "x"]]
			])
		)(
			"in the %s flow, the assignment to the %s member the run deleted and then defined without a writability throws a TypeError",
			async (flowName, _shape, memberPath) => {
				const made = await deleteDefineThenWrite(FLOWS[flowName], api, memberPath, { value: 1, configurable: true }, 9);
				expect(made.removed).toBe("ok");
				expect(made.defined).toBe("ok");
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(1);
				expect(made.listed).toBe(false);
			}
		);
	}
);

describe.each(CONFIGS)(
	"Context > a definition naming an accessor ends the value the next definition keeps (#1493) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		// Plain JavaScript: the accessor definition made the member an accessor, and the data definition over
		// it answered the value undefined, so the member reads undefined — the walk ends as gone at the accessor.
		it.each(
			["run", "fullScope", "runInRun", "fullInRun"].flatMap((flowName) => [
				[flowName, "root", ["w"]],
				[flowName, "namespace", ["ns", "x"]]
			])
		)(
			"in the %s flow, the %s member the run set, defined an accessor and then defined without a value reads undefined",
			async (flowName, _shape, memberPath) => {
				const made = await setAccessorDefineThenRead(FLOWS[flowName], api, memberPath);
				expect(made.seeded).toBe("ok");
				expect(made.accessor).toBe("ok");
				expect(made.defined).toBe("ok");
				expect(made.seen).toBeUndefined();
			}
		);
	}
);
