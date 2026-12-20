/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-run-view.test.vitest.mjs
 *	@Date: 2026-12-18T13:16:19-08:00 (1797628579)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T10:46:42-08:00 (1797792402)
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
 * @param {object} [preDescriptor] - A definition the flow makes first, before the one the row writes
 *   against — the unlock or the attribute change the later definition and assignment answer.
 * @returns {Promise<{defined: string, outcome: string, seen: *}>} What the flow made.
 */
const defineAndWrite = (flow, api, path, descriptor, value, preDescriptor) =>
	flow(api, async () => {
		if (preDescriptor !== undefined) await api.m.def(path, preDescriptor);
		const defined = await api.m.def(path, descriptor);
		const wrote = await api.m.set(path, value);
		return { defined, outcome: wrote.outcome, seen: wrote.seen };
	});

/** The member paths the descriptor and attribute rows write at, root and namespace. */
const DESCRIPTOR_PATHS = [
	["root", ["acc"]],
	["namespace", ["ns", "acc"]]
];

/** The flows a nested run's write takes: a run nested in a run, and a full-isolation scope nested in a run. */
const NESTED_FLOWS = [
	["a run nested in a run", FLOWS.runInRun],
	["a full scope nested in a run", FLOWS.fullInRun]
];

/** The member paths of every flow table: the flow's name, the shape, the flow, then the member path. */
const everyFlowOn = (paths) =>
	[["run", FLOWS.run], ["a full scope", FLOWS.fullScope], ...NESTED_FLOWS].flatMap(([flowName, flow]) =>
		paths.map(([shape, memberPath]) => [flowName, shape, flow, memberPath])
	);

/** The nested flows on the member paths: the flow's name, the shape, the flow, then the member path. */
const nestedFlowOn = (paths) =>
	NESTED_FLOWS.flatMap(([flowName, flow]) => paths.map(([shape, memberPath]) => [flowName, shape, flow, memberPath]));

/** The member paths the rows write at, root and namespace. */
const BOTH_PATHS = [
	["root", ROOT_PATH],
	["namespace", NS_PATH]
];

/**
 * Define the member in the outer flow, then write it in the nested flow: what the outer run's record holds
 * the member with is what the inner run's write answers.
 * @param {Function} flow - The nested flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} path - The member's path.
 * @param {object} descriptor - The definition the outer flow makes.
 * @param {*} value - The value the inner flow assigns.
 * @param {Function} [write] - The write leaf the inner flow calls, taking the path and the value.
 * @returns {Promise<{defined: string, outcome: string, seen: *}>} What the flows made.
 */
const outerDefineInnerWrite = (flow, api, path, descriptor, value, write = null) =>
	flow(api, async () => {
		const defined = await api.m.def(path, descriptor);
		const wrote = write ? await write(path, value) : await api.m.set(path, value);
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
			"/** The symbol the symbol rows write, so the host and the module hold the same member key. */",
			'const PROBE_SYM = Symbol("run.probe");',
			"export function probeSym() {",
			"\treturn PROBE_SYM;",
			"}",
			"/** The own descriptor of the member at `parts`, as a plain shape. */",
			"export function descriptor(parts) {",
			"\treturn shaped(Object.getOwnPropertyDescriptor(walk(self, parts), parts[parts.length - 1]));",
			"}",
			"/** The own descriptor of the symbol member `sym` at `parts`, as a plain shape. */",
			"export function descSym(parts, sym) {",
			"\treturn shaped(Object.getOwnPropertyDescriptor(walk(self, parts), sym));",
			"}",
			"/** A definition module code makes on the symbol member `sym` at `parts`, with what it answered. */",
			"export function defSym(parts, sym, descriptor) {",
			"\ttry {",
			"\t\tObject.defineProperty(walk(self, parts), sym, descriptor);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A strict-mode assignment to the symbol member `sym` at `parts`, with the outcome and what it reads back. */",
			"export function setSym(parts, sym, value) {",
			"\ttry {",
			"\t\twalk(self, parts)[sym] = value;",
			'\t\treturn { outcome: "ok", seen: readSym(parts, sym) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: readSym(parts, sym) };",
			"\t}",
			"}",
			"/** What `self` reads at the symbol member `sym` at `parts`. */",
			"export function readSym(parts, sym) {",
			"\treturn walk(self, parts)?.[sym];",
			"}",
			"/** An accessor at `parts` whose getter reads and setter writes a backing the module holds; answers the backing. */",
			"export function acc(parts, start) {",
			"\tlet backed = start;",
			"\tObject.defineProperty(walk(self, parts), parts[parts.length - 1], {",
			"\t\tget: () => backed,",
			"\t\tset: (v) => {",
			"\t\t\tbacked = v;",
			"\t\t},",
			"\t\tenumerable: true,",
			"\t\tconfigurable: true",
			"\t});",
			"\treturn read(parts);",
			"}",
			"/** A strict-mode assignment with the error's code for the outcome, and what it reads back. */",
			"export function setCode(parts, value) {",
			"\ttry {",
			"\t\twalk(self, parts)[parts[parts.length - 1]] = value;",
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.code ?? error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}",
			"/** A non-strict assignment to the member at `parts`, with the outcome and what it reads back. */",
			"export function setSloppy(parts, value) {",
			'\tnew Function("at", "key", "value", "at[key] = value;")(walk(self, parts), parts[parts.length - 1], value);',
			'\treturn { outcome: "ok", seen: read(parts) };',
			"}",
			"/** A non-strict assignment with the error's code for the outcome, and what it reads back. */",
			"export function setCodeSloppy(parts, value) {",
			"\ttry {",
			'\t\tnew Function("at", "key", "value", "at[key] = value;")(walk(self, parts), parts[parts.length - 1], value);',
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.code ?? error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}",
			"/** A non-strict assignment to the symbol member `sym` at `parts`, with the outcome and what it reads back. */",
			"export function setSymSloppy(parts, sym, value) {",
			'\tnew Function("at", "key", "value", "at[key] = value;")(walk(self, parts), sym, value);',
			'\treturn { outcome: "ok", seen: readSym(parts, sym) };',
			"}",
			"/** A member descriptor as a plain shape: the kind, the attributes it holds, and whether it has halves. */",
			"function shaped(described) {",
			"\tif (described === undefined) return null;",
			"\treturn {",
			"\t\t__proto__: null,",
			'\t\tkind: "value" in described ? "data" : "accessor",',
			'\t\tvalue: "value" in described ? described.value : undefined,',
			'\t\twritable: "value" in described ? described.writable === true : undefined,',
			"\t\tenumerable: described.enumerable === true,",
			"\t\tconfigurable: described.configurable === true,",
			'\t\thasGet: "get" in described && typeof described.get === "function",',
			'\t\thasSet: "set" in described && typeof described.set === "function"',
			"\t};",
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

describe.each(CONFIGS)("Context > a nested run takes the write the outer run unlocked (#1601) — $name", ({ config }) => {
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

	it.each(nestedFlowOn(BOTH_PATHS))(
		"in %s, the inner strict assignment to the %s member takes it",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await outerDefineInnerWrite(flow, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each(nestedFlowOn(BOTH_PATHS))(
		"in %s, the inner sloppy assignment to the %s member takes it",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await outerDefineInnerWrite(flow, api, memberPath, { writable: true }, 9, api.m.setSloppy);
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

describe.each(CONFIGS)("Context > a definition naming no value or accessor half keeps the accessor (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(DESCRIPTOR_PATHS))(
		"in %s, the partial definition of the %s accessor keeps the getter, the setter and the write",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const started = await api.m.acc(memberPath, 1);
				const defined = await api.m.def(memberPath, { enumerable: false });
				const readBefore = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { started, defined, readBefore, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.started).toBe(1);
			expect(made.defined).toBe("ok");
			expect(made.readBefore).toBe(1);
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: false,
				configurable: true,
				hasGet: true,
				hasSet: true
			});
		}
	);

	it.each(everyFlowOn(DESCRIPTOR_PATHS))(
		"in %s, a definition naming a value over the %s accessor makes it data",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const started = await api.m.acc(memberPath, 1);
				const defined = await api.m.def(memberPath, { value: 5 });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { started, defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.started).toBe(1);
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBe(5);
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(5);
			expect(made.described).toEqual({
				kind: "data",
				value: 5,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);
});

describe.each(CONFIGS)("Context > a setter the run defines runs at the root too (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, the assignment to the %s accessor the run defined runs its setter",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const started = await api.m.acc(memberPath, 1);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { started, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.started).toBe(1);
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: true,
				configurable: true,
				hasGet: true,
				hasSet: true
			});
		}
	);
});

describe.each(CONFIGS)("Context > a setter the run defines runs over a member the host locked (#1601) — $name", ({ config }) => {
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

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, the assignment to the %s accessor the run defined over the locked member runs its setter",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const started = await api.m.acc(memberPath, 1);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { started, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.started).toBe(1);
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: true,
				configurable: true,
				hasGet: true,
				hasSet: true
			});
		}
	);
});

describe.each(CONFIGS)("Context > an assignment changes only the value (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, the assignment to the %s member keeps the attributes an earlier definition left",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 1, writable: true, enumerable: false, configurable: true });
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "data",
				value: 9,
				writable: true,
				enumerable: false,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(
		everyFlowOn([
			["root", ["n6"]],
			["namespace", ["ns", "n6"]]
		])
	)(
		"in %s, the assignment to the new %s member the run made writable keeps the definition's attributes",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { writable: true });
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				// The definition leaves the new member the defaults a plain object takes (enumerable and configurable
				// false); the assignment keeps them. A member the run holds reports configurable through the view, as
				// every run-held member does — the view's target holds none of the record's members, so the engine's
				// invariant lets it report none as fixed — so the definition's fixed default is read from what the
				// view refuses later: a definition that names configurable over it is refused.
				const redefined = await api.m.def(memberPath, { configurable: true });
				return { defined, outcome: wrote.outcome, seen: wrote.seen, described, redefined };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "data",
				value: 9,
				writable: true,
				enumerable: false,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
			expect(made.redefined).toBe("TypeError");
		}
	);

	it.each(nestedFlowOn(BOTH_PATHS))(
		"in %s, the inner definitions over the outer run's assignment keep the attributes the assignment made",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const outerWrote = await api.m.set(memberPath, 2);
				const inner = await api.slothlet.context.run({}, async () => {
					const defined = await api.m.def(memberPath, { value: 3 });
					const described = await api.m.descriptor(memberPath);
					const wrote = await api.m.set(memberPath, 4);
					const describedAfter = await api.m.descriptor(memberPath);
					return { defined, described, outcome: wrote.outcome, seen: wrote.seen, describedAfter };
				});
				return { outerOutcome: outerWrote.outcome, ...inner };
			});
			expect(made.outerOutcome).toBe("ok");
			expect(made.defined).toBe("ok");
			expect(made.described).toEqual({
				kind: "data",
				value: 3,
				writable: true,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(4);
			expect(made.describedAfter).toEqual({
				kind: "data",
				value: 4,
				writable: true,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);
});

describe.each(CONFIGS)("Context > a definition's omitted attributes come from the member it defines (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining a getter over the %s member keeps it enumerable and refuses the write",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { get: () => 7 });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBe(7);
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: true,
				configurable: true,
				hasGet: true,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining a setter over the %s member keeps it enumerable and runs the setter",
		async (_flowName, shape, flow, memberPath) => {
			// The setter's `this` is the object the write was made on: the probe member it writes lands beside the
			// accessor, at the root for a root member and on the namespace for one of its members.
			const probePath = shape === "root" ? ["probeGot"] : ["ns", "probeGot"];
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, {
					set: function (v) {
						this.probeGot = v;
					}
				});
				const wrote = await api.m.set(memberPath, 9);
				const taken = await api.m.read(probePath);
				const readNow = await api.m.read(memberPath);
				const described = await api.m.descriptor(memberPath);
				return { defined, outcome: wrote.outcome, taken, readNow, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.taken).toBe(9);
			expect(made.readNow).toBeUndefined();
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: true
			});
		}
	);

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining a getter of undefined over the %s member keeps it enumerable and reads undefined",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { get: undefined });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBeUndefined();
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBeUndefined();
			expect(made.described).toEqual({
				kind: "accessor",
				value: undefined,
				writable: undefined,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(DESCRIPTOR_PATHS))(
		"in %s, defining writable over the %s accessor the run defined makes it read-only data",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const started = await api.m.acc(memberPath, 1);
				const defined = await api.m.def(memberPath, { writable: false });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { started, defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.started).toBe(1);
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBeUndefined();
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBeUndefined();
			expect(made.described).toEqual({
				kind: "data",
				value: undefined,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining a value and enumerable over the %s member keeps it writable",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5, enumerable: false });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBe(5);
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.described).toEqual({
				kind: "data",
				value: 9,
				writable: true,
				enumerable: false,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, definitions naming one attribute each leave both on the %s member",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const first = await api.m.def(memberPath, { enumerable: false });
				const second = await api.m.def(memberPath, { writable: false });
				const described = await api.m.descriptor(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				return { first, second, described, outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.first).toBe("ok");
			expect(made.second).toBe("ok");
			expect(made.described).toEqual({
				kind: "data",
				value: 1,
				writable: false,
				enumerable: false,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(1);
		}
	);
});

describe.each(CONFIGS)("Context > a definition over a member the host locked keeps what it holds (#1601) — $name", ({ config }) => {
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

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining a value over the %s member keeps it read-only",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5 });
				const readNow = await api.m.read(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.readNow).toBe(5);
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(5);
			expect(made.described).toEqual({
				kind: "data",
				value: 5,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, the sloppy assignment to the %s member the run defined a value over stays refused",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5 });
				const wrote = await api.m.setSloppy(memberPath, 9);
				const described = await api.m.descriptor(memberPath);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(5);
			expect(made.described).toEqual({
				kind: "data",
				value: 5,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);
});

describe.each(CONFIGS)("Context > a symbol member follows the same write rules (#1601) — $name", ({ config }) => {
	let api;
	let SYM;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		SYM = await api.m.probeSym();
		// The host locks the root's symbol member (still configurable), the way it locks `w`, and the
		// namespace's symbol member, for the unlock row to take.
		Object.defineProperty(api, SYM, { value: 1, writable: false, configurable: true, enumerable: true });
		Object.defineProperty(api.ns, SYM, { value: 1, writable: false, configurable: true, enumerable: true });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, the assignment to the %s symbol member the run defined read-only throws a TypeError",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.defSym(memberPath, SYM, { value: 1, writable: false, configurable: true, enumerable: true });
				const wrote = await api.m.setSym(memberPath, SYM, 9);
				const described = await api.m.descSym(memberPath, SYM);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(1);
			expect(made.described).toEqual({
				kind: "data",
				value: 1,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the assignment to the root symbol member the host locked throws a TypeError", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const wrote = await api.m.setSym([], SYM, 9);
			return { outcome: wrote.outcome, seen: wrote.seen };
		});
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the run's definition of the namespace symbol member the host locked makes the assignment succeed", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const locked = Object.getOwnPropertyDescriptor(api.ns, SYM);
			const defined = await api.m.defSym(NS_PATH, SYM, { writable: true });
			const wrote = await api.m.setSym(NS_PATH, SYM, 9);
			return { locked, defined, outcome: wrote.outcome, seen: wrote.seen };
		});
		expect(made.locked?.writable).toBe(false);
		expect(made.locked?.configurable).toBe(true);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the sloppy assignment to the root symbol member the run defined read-only stays refused", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const defined = await api.m.defSym(ROOT_PATH, SYM, { value: 1, writable: false, configurable: true, enumerable: true });
			const wrote = await api.m.setSymSloppy(ROOT_PATH, SYM, 9);
			const readBack = await api.m.readSym(ROOT_PATH, SYM);
			return { defined, outcome: wrote.outcome, readBack };
		});
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.readBack).toBe(1);
	});

	it("the instance keeps the symbol members as it holds them after the rows", async () => {
		expect(api[SYM]).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, SYM)?.writable).toBe(false);
		expect(api.ns[SYM]).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a write a rule denies on a locked member answers PERMISSION_DENIED (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			...config,
			base: BASE,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "m.set", target: "w:write", effect: "deny" },
					{ caller: "m.set", target: "ns.x:write", effect: "deny" },
					{ caller: "m.setCode", target: "w:write", effect: "deny" },
					{ caller: "m.setCode", target: "ns.x:write", effect: "deny" },
					{ caller: "m.setSloppy", target: "w:write", effect: "deny" },
					{ caller: "m.setSloppy", target: "ns.x:write", effect: "deny" },
					{ caller: "m.setCodeSloppy", target: "w:write", effect: "deny" },
					{ caller: "m.setCodeSloppy", target: "ns.x:write", effect: "deny" }
				]
			}
		});
		await api.m.seed();
		Object.defineProperty(api, "w", { writable: false });
		Object.defineProperty(api.ns, "x", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(nestedFlowOn(BOTH_PATHS))(
		"in %s, the inner strict assignment to the %s member the rule denies answers PERMISSION_DENIED",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const wrote = await api.m.setCode(memberPath, 9);
				return { outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.outcome).toBe("PERMISSION_DENIED");
			expect(made.seen).toBe(1);
		}
	);

	it.each(nestedFlowOn(BOTH_PATHS))(
		"in %s, the inner sloppy assignment to the %s member the rule denies answers PERMISSION_CAPABILITY_REFUSED",
		async (_flowName, _shape, flow, memberPath) => {
			// A sloppy assignment the rule denies is refused by the capability the write needs before the write
			// check runs, as it is outside the fix and on next: the answer is the capability's, not silence.
			const made = await flow(api, async () => {
				const wrote = await api.m.setCodeSloppy(memberPath, 9);
				return { outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.outcome).toBe("PERMISSION_CAPABILITY_REFUSED");
			expect(made.seen).toBe(1);
		}
	);
});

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
