/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-run-view.test.vitest.mjs
 *	@Date: 2026-12-18T13:16:19-08:00 (1797628579)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:10-08:00 (1798825450)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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
import { RUN_COPY, RUN_SELF } from "#helpers/flow-stores";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "run-readonly-run-view");
const BASE = path.join(ROOT, "api");

const CONFIGS = getMatrixConfigs({ hook: { enabled: true } }).map(({ name, config }) => ({
	name,
	config: { ...config, api: { ...config.api, mutations: { ...config.api?.mutations, freeze: true } } }
}));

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

/**
 * One step run as module code, with its outcome: `"ok"` (or the step's value) or the error's name,
 * the same shape the module leaves answer with.
 * @param {Function} fn - The step.
 * @returns {string|*} The outcome.
 */
const step = (fn) => {
	try {
		const value = fn();
		return value === undefined ? "ok" : value;
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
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

/** The nested flows a row steps through itself: the flow's name, then how the inner flow opens. */
const NESTED_KINDS = [
	["a run nested in a run", "run"],
	["a full scope nested in a run", "scope"]
];

/**
 * Run one step in an outer run, then one step in the nested flow, then read what the outer run sees: each
 * step runs at its own level, so the outer run's record and the inner flow's record answer separately.
 * @param {object} api - The instance.
 * @param {string} kind - How the inner flow opens: `"run"` for a run, `"scope"` for a full-isolation scope.
 * @param {Function} outerStep - The step the outer run takes.
 * @param {Function} innerStep - The step the inner flow takes.
 * @param {Function} outerRead - The read the outer run makes after the inner flow closes.
 * @returns {Promise<{outer: *, inner: *, seen: *}>} What the outer step made, what the inner step made and
 *   what the outer run reads afterwards.
 */
const outerThenNested = (api, kind, outerStep, innerStep, outerRead) =>
	api.slothlet.context.run({}, async () => {
		const outer = await outerStep();
		const inner = await (kind === "run"
			? api.slothlet.context.run({}, innerStep)
			: api.slothlet.context.scope({ context: {}, isolation: "full", fn: innerStep }));
		return { outer, inner, seen: await outerRead() };
	});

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

/** The member paths of the accessors the host defines for the value-definition rows, root and namespace. */
const HVA_PATHS = [
	["root", ["hva"]],
	["namespace", ["ns", "hva"]]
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
	// A non-strict assignment, as a module of its own: a `.cjs` file's body is sloppy, so the write meets the
	// member's own rules as a sloppy write does, with no capability of its own in the way. It lives beside the api
	// tree, in a lib folder of its own — module code imports lib files, never a file the tree composes.
	mkdirSync(path.join(ROOT, "lib"), { recursive: true });
	writeFileSync(path.join(ROOT, "lib", "sloppy.cjs"), "module.exports = (o, k, v) => { o[k] = v; };\n");
	writeFileSync(
		path.join(BASE, "m.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			'import sloppy from "../lib/sloppy.cjs";',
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
			"/** The object at `parts`: every segment walked, for the rows that name the holder itself. */",
			"function objectAt(base, parts) {",
			"\tlet cur = base;",
			"\tfor (const key of parts) cur = cur?.[key];",
			"\treturn cur;",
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
			"/** The namespace holding the members the host holds fixed: they stand on the object before it is `self.ns`,",
			" * so the node's content holds them as the host would, and the view answers them as the content does. */",
			"export function seedFixed() {",
			"\tconst ns = { x: 1 };",
			'\tObject.defineProperty(ns, "fw", { value: 1, writable: true, enumerable: true, configurable: false });',
			'\tObject.defineProperty(ns, "fro", { value: 1, writable: false, enumerable: true, configurable: false });',
			"\tconst backed = { value: 1 };",
			'\tObject.defineProperty(ns, "fa", { get: () => backed.value, set: (v) => { backed.value = v; }, enumerable: true, configurable: false });',
			'\tObject.defineProperty(ns, "ro", { value: 1, writable: false, enumerable: true, configurable: true });',
			'\tObject.defineProperty(ns, "acc", { get: () => backed.value, set: (v) => { backed.value = v; }, enumerable: true, configurable: true });',
			"\tself.ns = ns;",
			"\treturn true;",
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
			"\tsloppy(walk(self, parts), parts[parts.length - 1], value);",
			'\treturn { outcome: "ok", seen: read(parts) };',
			"}",
			"/** A non-strict assignment with the error's code for the outcome, and what it reads back. */",
			"export function setCodeSloppy(parts, value) {",
			"\ttry {",
			"\t\tsloppy(walk(self, parts), parts[parts.length - 1], value);",
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.code ?? error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}",
			"/** A non-strict assignment to the symbol member `sym` at `parts`, with the outcome and what it reads back. */",
			"export function setSymSloppy(parts, sym, value) {",
			"\tsloppy(walk(self, parts), sym, value);",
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
			"/** The dotted-key shapes the rows write at: an object the namespace's own value holds and a class instance. */",
			"export function seedDotted() {",
			'\tself.ns = { x: 1, cfg: { "index.html": 1, a: { b: "deep" }, plain: 1 } };',
			"\tclass Box {",
			"\t\tconstructor() {",
			"\t\t\tthis.v = 1;",
			"\t\t}",
			"\t}",
			"\tself.inst = new Box();",
			"\treturn true;",
			"}",
			"/** A class instance on `self`, for the rows that write to one of its members. */",
			"export function seedInst() {",
			"\tclass Box {",
			"\t\tconstructor() {",
			"\t\t\tthis.n = 1;",
			"\t\t}",
			"\t}",
			"\tself.inst = new Box();",
			"\treturn true;",
			"}",
			"/** A strict-mode assignment of the literal key `key` on the holder at `parts`, with the outcome and what it reads back. */",
			"export function setKey(parts, key, value) {",
			"\ttry {",
			"\t\tobjectAt(self, parts)[key] = value;",
			'\t\treturn { outcome: "ok", seen: readKey(parts, key) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: readKey(parts, key) };",
			"\t}",
			"}",
			"/** What the holder at `parts` reads at the literal key `key`. */",
			"export function readKey(parts, key) {",
			"\treturn objectAt(self, parts)?.[key];",
			"}",
			"/** Module code the row hands in, run with `self`, so one call holds the view across steps. */",
			"export function mirror(fn) {",
			"\treturn fn(self);",
			"}",
			"/** A definition of the literal key `key` on the holder at `parts`, with what it answered. */",
			"export function defKey(parts, key, descriptor) {",
			"\ttry {",
			"\t\tObject.defineProperty(objectAt(self, parts), key, descriptor);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A strict-mode deletion of the literal key `key` on the holder at `parts`, with the outcome and what it reads back. */",
			"export function delKey(parts, key) {",
			"\ttry {",
			"\t\tdelete objectAt(self, parts)[key];",
			'\t\treturn { outcome: "ok", seen: readKey(parts, key) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: readKey(parts, key) };",
			"\t}",
			"}",
			"/** Whether the holder at `parts` holds the literal key `key`, and whether Object.keys lists it. */",
			"export function heldKey(parts, key) {",
			"\tconst holder = objectAt(self, parts);",
			"\treturn { held: key in holder, listed: Object.keys(holder).includes(key) };",
			"}",
			"/** The holder at `parts` as JSON, with what a literal key reads there. */",
			"export function jsonKey(parts, key) {",
			"\treturn { json: JSON.stringify(objectAt(self, parts)), seen: readKey(parts, key) };",
			"}",
			"/** A definition of the literal dotted key `key` on `self` itself, with what it answered. */",
			"export function defRootKey(key, descriptor) {",
			"\ttry {",
			"\t\tObject.defineProperty(self, key, descriptor);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A strict-mode assignment of the literal dotted key `key` on `self` itself, with the outcome and what it reads back. */",
			"export function setRootKey(key, value) {",
			"\ttry {",
			"\t\tself[key] = value;",
			'\t\treturn { outcome: "ok", seen: self[key] };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: self[key] };",
			"\t}",
			"}",
			"/** What `self` reads at the literal dotted key `key`, and whether it holds it. */",
			"export function rootKey(key) {",
			"\treturn { seen: self[key], held: key in self };",
			"}",
			"/** A strict-mode deletion of the member of `self` at `parts`, with the outcome and what it reads back. */",
			"export function del(parts) {",
			"\ttry {",
			"\t\tdelete walk(self, parts)[parts[parts.length - 1]];",
			'\t\treturn { outcome: "ok", seen: read(parts) };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: read(parts) };",
			"\t}",
			"}",
			"/** A second symbol the symbol rows write, one the host holds nothing of. */",
			'const PROBE_SYM_TWO = Symbol("run.probe.two");',
			"export function probeSym2() {",
			"\treturn PROBE_SYM_TWO;",
			"}",
			"/** An accessor at `parts` whose getter reads a backing the module holds; answers the backing. */",
			"export function accGet(parts, start) {",
			"\tlet backed = start;",
			"\tObject.defineProperty(walk(self, parts), parts[parts.length - 1], {",
			"\t\tget: () => backed,",
			"\t\tenumerable: true,",
			"\t\tconfigurable: true",
			"\t});",
			"\treturn read(parts);",
			"}",
			"/** Many strict assignments to the member at `parts`, with what it reads back at the end. */",
			"export function setMany(parts, n) {",
			"\tconst at = walk(self, parts);",
			"\tconst key = parts[parts.length - 1];",
			"\tfor (let index = 0; index < n; index++) at[key] = index;",
			"\treturn read(parts);",
			"}",
			"/** A write through an object that inherits from the holder of the member at `parts`: whether it landed on",
			" * the receiver, what the run reads at the member after it, and whether the member the holder answers is",
			" * still an accessor (the write ran its setter) or is data (the write landed as one). */",
			"export function recvThrough(parts) {",
			"\tconst holder = walk(self, parts);",
			"\tconst key = parts[parts.length - 1];",
			"\tconst receiver = Object.create(holder);",
			"\ttry {",
			"\t\treceiver[key] = 9;",
			"\t} catch (error) {",
			"\t\treturn { threw: error?.constructor?.name ?? String(error), own: Object.hasOwn(receiver, key), read: read(parts) };",
			"\t}",
			"\tconst described = Object.getOwnPropertyDescriptor(holder, key);",
			'\treturn { own: Object.hasOwn(receiver, key), read: read(parts), held: described && { accessor: !("value" in described), value: described.value } };',
			"}",
			"/** A closing of `self` itself: freeze, seal or preventExtensions, with what it answered. */",
			"export function closeSelf(kind) {",
			"\ttry {",
			'\t\tif (kind === "freeze") Object.freeze(self);',
			'\t\telse if (kind === "seal") Object.seal(self);',
			"\t\telse Object.preventExtensions(self);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** A closing of the holder of the member at `parts`: freeze, seal or preventExtensions, with what it answered. */",
			"export function closeAt(parts, kind) {",
			"\ttry {",
			"\t\tconst at = walk(self, parts);",
			'\t\tif (kind === "freeze") Object.freeze(at);',
			'\t\telse if (kind === "seal") Object.seal(at);',
			"\t\telse Object.preventExtensions(at);",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** Whether the holder of the member at `parts` takes a new key now. */",
			"export function takesNewKey(parts, key) {",
			"\ttry {",
			"\t\twalk(self, parts)[key] = 9;",
			'\t\treturn "ok";',
			"\t} catch (error) {",
			"\t\treturn error?.constructor?.name ?? String(error);",
			"\t}",
			"}",
			"/** The JSON of the member at `parts`, as module code stringifies it. */",
			"export function json(parts) {",
			"\treturn JSON.stringify(walk(self, parts)[parts[parts.length - 1]]);",
			"}",
			"/** The keys Object.keys lists on the member at `parts` (the member itself, not its holder). */",
			"export function keysOf(parts) {",
			"\treturn Object.keys(walk(self, parts)[parts[parts.length - 1]]);",
			"}",
			"/** The shapes the array and JSON rows read: an array and an object the instance holds under ns. */",
			"export function seedShapes() {",
			"\tself.ns.arr = [1, 2, 3];",
			"\tself.ns.inner = { held: 1 };",
			"\treturn true;",
			"}",
			"/** A push of 4 onto the member at `parts`, with what the member reads back. */",
			"export function pushArr(parts) {",
			"\twalk(self, parts)[parts[parts.length - 1]].push(4);",
			"\treturn read(parts);",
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

describe.each(CONFIGS)("Context > a nested run takes the write the outer run unlocked (#1493) — $name", ({ config }) => {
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

describe.each(CONFIGS)(
	"Context > a one-name write to the class instance member the run defined a setter on (#1601) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seedInst();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it.each(everyFlowOn([["the instance's member", ["inst", "n"]]]))(
			"in %s, the assignment to the accessor the run defined on the instance's member runs its setter",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const defined = await api.m.acc(memberPath, 1);
					const wrote = await api.m.set(memberPath, 9);
					const described = await api.m.descriptor(memberPath);
					return { defined, outcome: wrote.outcome, seen: wrote.seen, described };
				});
				expect(made.defined).toBe(1);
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
	}
);

describe.each(CONFIGS)("Context > an assignment by path does not ask the literal dotted name at the root (#1601) — $name", ({ config }) => {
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
		["a run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the assignment by path over the host's literal getter-only key ns.x takes and reads ns.x", async (_name, flow) => {
		Object.defineProperty(api, "ns.x", { get: () => 1, enumerable: true, configurable: true });
		const made = await flow(api, async () => {
			const wrote = await api.m.setRootKey("ns.x", 9);
			return { ...wrote, path: await api.m.read(["ns", "x"]) };
		});
		expect(made.outcome).toBe("ok");
		expect(made.path).toBe(9);
	});

	it.each([
		["a run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the assignment by path over the host's literal accessor key ns.x takes and runs no setter", async (_name, flow) => {
		let setterRan = 0;
		Object.defineProperty(api, "ns.x", {
			get: () => 1,
			set: (value) => {
				setterRan = value;
			},
			enumerable: true,
			configurable: true
		});
		const made = await flow(api, async () => {
			const wrote = await api.m.setRootKey("ns.x", 9);
			return { ...wrote, path: await api.m.read(["ns", "x"]) };
		});
		expect(made.outcome).toBe("ok");
		expect(made.path).toBe(9);
		expect(setterRan).toBe(0);
	});

	it.each([
		["a run", FLOWS.run],
		["a nested run", FLOWS.runInRun]
	])("in %s, the assignment by path over the literal key the run defined takes and reads ns.k", async (_name, flow) => {
		const made = await flow(api, async () => {
			const defined = await api.m.defRootKey("ns.k", { value: 1, writable: true, enumerable: true, configurable: true });
			const wrote = await api.m.setRootKey("ns.k", 2);
			return { defined, ...wrote, path: await api.m.read(["ns", "k"]) };
		});
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.path).toBe(2);
	});

	it("in a run, the assignment by path over the literal getter the run defined takes and reads ns.x", async () => {
		const made = await FLOWS.run(api, async () => {
			const defined = await api.m.defRootKey("ns.x", { get: () => 1, enumerable: true, configurable: true });
			const wrote = await api.m.setRootKey("ns.x", 3);
			return { defined, ...wrote, path: await api.m.read(["ns", "x"]) };
		});
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.path).toBe(3);
	});

	it("in a nested run, the assignment by path over the literal getter the outer run defined refuses, as next refuses it", async () => {
		// This row's own api: the rows before it leave the host's literal accessor standing, and a run's
		// definition over it completes from what stood beneath — an accessor with a setter, whose write takes.
		// The refusal here is the run-defined getter's own, with nothing beneath it.
		const fresh = await slothlet({ ...config, base: BASE, silent: true });
		try {
			await fresh.m.seed();
			const made = await FLOWS.runInRun(fresh, async () => {
				await fresh.m.defRootKey("ns.x", { get: () => 1, enumerable: true, configurable: true });
				const wrote = await fresh.m.setRootKey("ns.x", 3);
				return { ...wrote, path: await fresh.m.read(["ns", "x"]) };
			});
			expect(made.outcome).toBe("TypeError");
			expect(made.path).toBe(1);
		} finally {
			await fresh.slothlet.shutdown();
		}
	});

	it("in a nested run, the assignment by path over a run's getter defined over the host's accessor runs the setter, as plain JavaScript does", async () => {
		// A run's definition that names one half of an accessor keeps the other half the accessor holds —
		// what plain JavaScript's definition does over a configurable accessor (#1601). The twin beside it
		// runs the same three steps on a plain object, and the api answers as the twin does.
		const twin = {};
		let twinRuns = 0;
		Object.defineProperty(twin, "ns.x", {
			get: () => 1,
			set: () => {
				twinRuns++;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(twin, "ns.x", { get: () => 1 });
		let twinOutcome = "ok";
		try {
			twin["ns.x"] = 3;
		} catch (error) {
			twinOutcome = error.constructor.name;
		}
		expect(twinOutcome).toBe("ok");
		expect(twinRuns).toBe(1);
		expect(twin["ns.x"]).toBe(1);

		const fresh = await slothlet({ ...config, base: BASE, silent: true });
		try {
			await fresh.m.seed();
			let setRuns = 0;
			Object.defineProperty(fresh, "ns.x", {
				get: () => 1,
				set: () => {
					setRuns++;
				},
				enumerable: true,
				configurable: true
			});
			const made = await FLOWS.runInRun(fresh, async () => {
				const defined = await fresh.m.defRootKey("ns.x", { get: () => 1 });
				const wrote = await fresh.m.setRootKey("ns.x", 3);
				return { defined, ...wrote, seen: await fresh.m.rootKey("ns.x") };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe(twinOutcome);
			expect(setRuns).toBe(twinRuns);
			expect(made.seen).toEqual({ seen: twin["ns.x"], held: true });
		} finally {
			await fresh.slothlet.shutdown();
		}
	});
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
			// The member the run holds stands as it was: a definition that would loosen it is refused, and the
			// refusal answers the engine's TypeError, as a definition refused over a member a proxy's target holds
			// fixed does (#1601).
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
		"in %s, the inner sloppy assignment to the %s member the rule denies answers PERMISSION_DENIED",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const wrote = await api.m.setCodeSloppy(memberPath, 9);
				return { outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.outcome).toBe("PERMISSION_DENIED");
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

/** The flows a three-level nesting takes: runs at every level, and a full scope at the innermost. */
const THREE_LEVEL_FLOWS = [
	[
		"a run in a run in a run",
		(api, outerStep, middleStep, innerStep) =>
			api.slothlet.context.run({}, async () => {
				const outer = await outerStep();
				const middle = await api.slothlet.context.run({}, async () => {
					const m = await middleStep();
					const inner = await api.slothlet.context.run({}, innerStep);
					return { m, inner };
				});
				return { outer, middle };
			})
	],
	[
		"a full scope in a run in a run",
		(api, outerStep, middleStep, innerStep) =>
			api.slothlet.context.run({}, async () => {
				const outer = await outerStep();
				const middle = await api.slothlet.context.run({}, async () => {
					const m = await middleStep();
					const inner = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: innerStep });
					return { m, inner };
				});
				return { outer, middle };
			})
	]
];

describe.each(CONFIGS)(
	"Context > a nested run's write to its own member runs nothing of the outer run's accessor (#1601) — $name",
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

		it.each(NESTED_KINDS.flatMap(([flowName, kind]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, kind, shape, memberPath])))(
			"in %s, the inner run's data member takes the assignment and the outer run's accessor stands at the %s",
			async (_flowName, kind, _shape, memberPath) => {
				const made = await outerThenNested(
					api,
					kind,
					() => api.m.acc(memberPath, 7),
					async () => {
						const defined = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: true });
						const wrote = await api.m.set(memberPath, 9);
						return { defined, outcome: wrote.outcome, seen: wrote.seen, innerSeen: await api.m.read(memberPath) };
					},
					() => api.m.read(memberPath)
				);
				expect(made.outer).toBe(7);
				expect(made.inner.defined).toBe("ok");
				expect(made.inner.outcome).toBe("ok");
				expect(made.inner.seen).toBe(9);
				expect(made.inner.innerSeen).toBe(9);
				expect(made.seen).toBe(7);
			}
		);

		it.each(NESTED_KINDS.flatMap(([flowName, kind]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, kind, shape, memberPath])))(
			"in %s, the inner run's assignment over a getter-only accessor of the outer run's takes at the %s",
			async (_flowName, kind, _shape, memberPath) => {
				const made = await outerThenNested(
					api,
					kind,
					() => api.m.accGet(memberPath, 7),
					async () => {
						const defined = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: true });
						const wrote = await api.m.set(memberPath, 9);
						return { defined, outcome: wrote.outcome, seen: wrote.seen, innerSeen: await api.m.read(memberPath) };
					},
					() => api.m.read(memberPath)
				);
				expect(made.outer).toBe(7);
				expect(made.inner.defined).toBe("ok");
				expect(made.inner.outcome).toBe("ok");
				expect(made.inner.seen).toBe(9);
				expect(made.inner.innerSeen).toBe(9);
				expect(made.seen).toBe(7);
			}
		);

		it.each(NESTED_KINDS.flatMap(([flowName, kind]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, kind, shape, memberPath])))(
			"in %s, the inner run's assignment over a member it deleted makes it anew and the outer run's accessor stands at the %s",
			async (_flowName, kind, _shape, memberPath) => {
				const made = await outerThenNested(
					api,
					kind,
					() => api.m.acc(memberPath, 7),
					async () => {
						const removed = await api.m.del(memberPath);
						const wrote = await api.m.set(memberPath, 9);
						return { removed, outcome: wrote.outcome, seen: wrote.seen, innerSeen: await api.m.read(memberPath) };
					},
					() => api.m.read(memberPath)
				);
				expect(made.outer).toBe(7);
				expect(made.inner.removed.outcome).toBe("ok");
				expect(made.inner.outcome).toBe("ok");
				expect(made.inner.seen).toBe(9);
				expect(made.inner.innerSeen).toBe(9);
				expect(made.seen).toBe(7);
			}
		);

		it("the instance keeps the members as it holds them after the rows", async () => {
			expect(api.w).toBe(1);
			expect(api.ns.x).toBe(1);
		});
	}
);

describe.each(CONFIGS)("Context > every run a write passes through answers with its own entry (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(THREE_LEVEL_FLOWS.flatMap(([flowName, flow]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, shape, flow, memberPath])))(
		"in %s, the middle run's unlock takes the inner run's assignment at the %s",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(
				api,
				() => api.m.def(memberPath, { value: 5, writable: false, configurable: true }),
				() => api.m.def(memberPath, { writable: true }),
				async () => {
					const wrote = await api.m.set(memberPath, 9);
					return { outcome: wrote.outcome, seen: wrote.seen };
				}
			);
			expect(made.outer).toBe("ok");
			expect(made.middle.m).toBe("ok");
			expect(made.middle.inner.outcome).toBe("ok");
			expect(made.middle.inner.seen).toBe(9);
		}
	);

	it.each(THREE_LEVEL_FLOWS.flatMap(([flowName, flow]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, shape, flow, memberPath])))(
		"in %s, the middle run's full writable definition takes the inner run's assignment at the %s",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(
				api,
				() => api.m.def(memberPath, { value: 5, writable: false, configurable: true }),
				() => api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: true }),
				async () => {
					const wrote = await api.m.set(memberPath, 9);
					return { outcome: wrote.outcome, seen: wrote.seen };
				}
			);
			expect(made.outer).toBe("ok");
			expect(made.middle.m).toBe("ok");
			expect(made.middle.inner.outcome).toBe("ok");
			expect(made.middle.inner.seen).toBe(9);
		}
	);

	it.each(THREE_LEVEL_FLOWS.flatMap(([flowName, flow]) => BOTH_PATHS.map(([shape, memberPath]) => [flowName, shape, flow, memberPath])))(
		"in %s, the middle run's deletion takes the inner run's assignment at the %s",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(
				api,
				() => api.m.def(memberPath, { value: 5, writable: false, configurable: true }),
				() => api.m.del(memberPath),
				async () => {
					const wrote = await api.m.set(memberPath, 9);
					return { outcome: wrote.outcome, seen: wrote.seen };
				}
			);
			expect(made.outer).toBe("ok");
			expect(made.middle.m.outcome).toBe("ok");
			expect(made.middle.inner.outcome).toBe("ok");
			expect(made.middle.inner.seen).toBe(9);
		}
	);

	it("the instance keeps the members as it holds them after the rows", async () => {
		expect(api.w).toBe(1);
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a root symbol member the host holds nothing of follows the record (#1601) — $name", ({ config }) => {
	let api;
	let SYM;
	let SYM2;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		SYM2 = await api.m.probeSym2();
		// The host holds a root symbol member of its own read-only, so the rows that unlock one the host locked have it.
		SYM = await api.m.probeSym();
		Object.defineProperty(api, SYM, { value: 1, writable: false, configurable: true, enumerable: true });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([["run", FLOWS.run], ["a full scope", FLOWS.fullScope], ...NESTED_FLOWS])(
		"in %s, the assignment to the root symbol member the run defined read-only throws a TypeError",
		async (_flowName, flow) => {
			const made = await flow(api, async () => {
				const defined = await api.m.defSym([], SYM2, { value: 1, writable: false, configurable: true, enumerable: true });
				const wrote = await api.m.setSym([], SYM2, 9);
				const described = await api.m.descSym([], SYM2);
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

	it.each(NESTED_FLOWS)(
		"in %s, the root symbol member the run defined naming no writability refuses the nested run's assignment as plain JavaScript's default does",
		async (_flowName, flow) => {
			const made = await flow(api, async () => {
				const defined = await api.m.defSym([], SYM2, { value: 2, configurable: true });
				const wrote = await api.m.setSym([], SYM2, 9);
				const readNow = await api.m.readSym([], SYM2);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, readNow };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(2);
			expect(made.readNow).toBe(2);
			expect(api[SYM2]).toBeUndefined();
		}
	);

	it.each(NESTED_FLOWS)(
		"in %s, the root symbol member the run defined writable takes the nested run's assignment",
		async (_flowName, flow) => {
			const made = await flow(api, async () => {
				const defined = await api.m.defSym([], SYM2, { value: 2, writable: true, configurable: true });
				const wrote = await api.m.setSym([], SYM2, 9);
				const readNow = await api.m.readSym([], SYM2);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, readNow };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.readNow).toBe(9);
			expect(api[SYM2]).toBeUndefined();
		}
	);

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the run's unlock of the root symbol member the host locked takes the assignment", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const locked = Object.getOwnPropertyDescriptor(api, SYM);
			const defined = await api.m.defSym([], SYM, { writable: true });
			const wrote = await api.m.setSym([], SYM, 9);
			const readNow = await api.m.readSym([], SYM);
			return { locked, defined, outcome: wrote.outcome, seen: wrote.seen, readNow };
		});
		expect(made.locked?.writable).toBe(false);
		expect(made.locked?.configurable).toBe(true);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
		expect(made.readNow).toBe(9);
	});

	it("the instance keeps the symbol members as it holds them after the rows", async () => {
		expect(api[SYM]).toBe(1);
		expect(api[SYM2]).toBeUndefined();
	});
});

describe.each(CONFIGS)("Context > a nested data write needs no call permission on the node (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			...config,
			base: BASE,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "m.**", target: "ns:call", effect: "deny" }]
			}
		});
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([["run", FLOWS.run], ...NESTED_FLOWS])(
		"in %s, the data write to the namespace member takes at every depth",
		async (_flowName, flow) => {
			const made = await flow(api, async () => {
				const wrote = await api.m.setCode(NS_PATH, 9);
				return { outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([["run", FLOWS.run], ...NESTED_FLOWS])(
		"in %s, the setter the run defines on the namespace member still meets the call check",
		async (_flowName, flow) => {
			const made = await flow(api, async () => {
				const accessor = await api.m.acc(NS_PATH, 7);
				const wrote = await api.m.setCode(NS_PATH, 9);
				return { accessor, outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.accessor).toBe(7);
			expect(made.outcome).toBe("PERMISSION_DENIED");
			expect(made.seen).toBe(7);
		}
	);

	it("the instance keeps the members as it holds them after the rows", async () => {
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)("Context > an assignment to an accessor the host defined runs its setter (#1601) — $name", ({ config }) => {
	let api;
	const backing = { root: 1, ns: 1, rootGet: 1 };

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "ha", {
			get: () => backing.root,
			set: (v) => {
				backing.root = v;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(api.ns, "ha", {
			get: () => backing.ns,
			set: (v) => {
				backing.ns = v;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(api, "hget", { get: () => backing.rootGet, enumerable: true, configurable: true });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(
		everyFlowOn([
			["root", ["ha"]],
			["namespace", ["ns", "ha"]]
		])
	)("in %s, the assignment to the %s accessor the host defined runs the host's setter", async (_flowName, _shape, flow, memberPath) => {
		const made = await flow(api, async () => {
			const wrote = await api.m.setCode(memberPath, 9);
			return { outcome: wrote.outcome, seen: wrote.seen };
		});
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
		if (memberPath.length === 1) expect(backing.root).toBe(9);
		else expect(backing.ns).toBe(9);
	});

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, a definition naming no half over the root accessor the host defined keeps its setter", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const defined = await api.m.def(["ha"], { enumerable: false });
			const wrote = await api.m.setCode(["ha"], 11);
			return { defined, outcome: wrote.outcome, seen: wrote.seen };
		});
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(11);
		expect(backing.root).toBe(11);
	});

	it.each([
		["run", FLOWS.run],
		["a full scope", FLOWS.fullScope]
	])("in %s, the assignment to the root accessor the host defined with no setter throws a TypeError", async (_flowName, flow) => {
		const made = await flow(api, async () => {
			const wrote = await api.m.setCode(["hget"], 9);
			return { outcome: wrote.outcome, seen: wrote.seen };
		});
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it("the instance keeps the accessors as it holds them after the rows", async () => {
		expect(api.ha).toBe(11);
		expect(api.ns.ha).toBe(9);
		expect(api.hget).toBe(1);
	});
});

describe.each(CONFIGS)(
	"Context > a definition that lowers the writability of a member the run made takes (#1601) — $name",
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

		it.each(everyFlowOn(BOTH_PATHS))(
			"in %s, defining the %s member writable then read-only takes and refuses the assignment",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const first = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: true });
					const second = await api.m.def(memberPath, { writable: false });
					const wrote = await api.m.set(memberPath, 9);
					const described = await api.m.desc(memberPath);
					return { first, second, outcome: wrote.outcome, seen: wrote.seen, described };
				});
				expect(made.first).toBe("ok");
				expect(made.second).toBe("ok");
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(5);
				expect(made.described).toEqual({
					value: 5,
					writable: false,
					enumerable: true,
					configurable: true,
					hasGet: false,
					hasSet: false
				});
			}
		);

		it("the instance keeps the members as it holds them after the rows", async () => {
			expect(api.w).toBe(1);
			expect(api.ns.x).toBe(1);
		});
	}
);

describe.each(CONFIGS)("Context > a value definition over an accessor makes the member read-only data (#1601) — $name", ({ config }) => {
	let api;
	const backing = { root: 1, ns: 1 };

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "hva", {
			get: () => backing.root,
			set: (v) => {
				backing.root = v;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(api.ns, "hva", {
			get: () => backing.ns,
			set: (v) => {
				backing.ns = v;
			},
			enumerable: true,
			configurable: true
		});
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn(BOTH_PATHS))(
		"in %s, defining the %s accessor then a value naming no writability makes it read-only, and the assignment throws",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const accessor = await api.m.def(memberPath, { get: () => 7, set: () => {}, enumerable: true, configurable: true });
				const defined = await api.m.def(memberPath, { value: 7 });
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.desc(memberPath);
				return { accessor, defined, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.accessor).toBe("ok");
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
			expect(made.described).toEqual({
				value: 7,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn(HVA_PATHS))(
		"in %s, a value definition over the %s accessor the host defined makes it read-only, and the assignment throws",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 7 });
				const wrote = await api.m.set(memberPath, 9);
				const described = await api.m.desc(memberPath);
				return { defined, outcome: wrote.outcome, seen: wrote.seen, described };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("TypeError");
			expect(made.seen).toBe(7);
			expect(made.described).toEqual({
				value: 7,
				writable: false,
				enumerable: true,
				configurable: true,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it("the instance keeps the members as it holds them after the rows", async () => {
		expect(api.w).toBe(1);
		expect(api.ns.x).toBe(1);
		expect(backing.root).toBe(1);
		expect(backing.ns).toBe(1);
	});
});

describe.each(CONFIGS)(
	"Context > a write through an object inheriting from the view runs the run's setter (#1601) — $name",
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

		it.each([
			["root", ["rk"]],
			["namespace", ["ns", "rk"]]
		])("in a run, the write through an object inheriting from the %s view runs the accessor", async (label, memberPath) => {
			const made = await FLOWS.run(api, async () => {
				const accessor = await api.m.acc(memberPath, 7);
				const hidden = await api.m.def(memberPath, { enumerable: false });
				const through = await api.m.recvThrough(memberPath);
				return { accessor, hidden, through, seen: await api.m.read(memberPath) };
			});
			expect(made.accessor).toBe(7);
			expect(made.hidden).toBe("ok");
			// The write ran the accessor's setter with the receiver as `this`: nothing landed on the receiver, the member
			// the holder answers is still the accessor, and the getter reads the value the setter set.
			expect(made.through).toEqual({ own: false, read: 9, held: { accessor: true, value: undefined } });
			expect(made.seen).toBe(9);
		});

		it("the instance keeps the members as it holds them after the rows", async () => {
			expect(api.w).toBe(1);
			expect(api.ns.x).toBe(1);
		});
	}
);

describe.each(CONFIGS)("Context > a run's data member over an accessor the host defined keeps the write (#1601) — $name", ({ config }) => {
	let api;
	const backing = { root: 1, ns: 1 };

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "hd", {
			get: () => backing.root,
			set: (v) => {
				backing.root = v;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(api.ns, "hd", {
			get: () => backing.ns,
			set: (v) => {
				backing.ns = v;
			},
			enumerable: true,
			configurable: true
		});
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(
		everyFlowOn([
			["root", ["hd"]],
			["namespace", ["ns", "hd"]]
		])
	)(
		"in %s, the run's data member over the %s accessor the host defined takes the assignment and runs no setter",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: true });
				const wrote = await api.m.set(memberPath, 9);
				return { defined, outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(backing.root).toBe(1);
			expect(backing.ns).toBe(1);
		}
	);

	it.each(
		everyFlowOn([
			["root", ["hd"]],
			["namespace", ["ns", "hd"]]
		])
	)(
		"in %s, the run's deletion of the %s accessor the host defined keeps the assignment off the setter",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const removed = await api.m.del(memberPath);
				const wrote = await api.m.set(memberPath, 9);
				return { removed, outcome: wrote.outcome, seen: wrote.seen };
			});
			expect(made.removed.outcome).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(backing.root).toBe(1);
			expect(backing.ns).toBe(1);
		}
	);

	it("the instance keeps the accessors as it holds them after the rows", async () => {
		expect(api.hd).toBe(1);
		expect(api.ns.hd).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a deletion of a member the run made fixed is refused (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(everyFlowOn([["namespace", NS_PATH]]))(
		"in %s, deleting the namespace member the run made fixed is refused as on an object",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: false });
				const removed = await api.m.del(memberPath);
				return { defined, removed, seen: await api.m.read(memberPath), described: await api.m.desc(memberPath) };
			});
			expect(made.defined).toBe("ok");
			expect(made.removed.outcome).toBe("TypeError");
			expect(made.seen).toBe(5);
			expect(made.described).toEqual({
				value: 5,
				writable: true,
				enumerable: true,
				configurable: false,
				hasGet: false,
				hasSet: false
			});
		}
	);

	it.each(everyFlowOn([["root", ROOT_PATH]]))(
		"in %s, the fixed definition of the root member through self is refused, and the member the run deleted stands deleted",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await flow(api, async () => {
				const defined = await api.m.def(memberPath, { value: 5, writable: true, enumerable: true, configurable: false });
				const removed = await api.m.del(memberPath);
				return { defined, removed, seen: await api.m.read(memberPath), described: await api.m.desc(memberPath) };
			});
			// The shared `self` is no run's to hold a member of fixed, so the fixed definition is refused; the member
			// the run deletes is the instance's, which takes the deletion, as on an open object.
			expect(made.defined).toBe("TypeError");
			expect(made.removed.outcome).toBe("ok");
			expect(made.seen).toBeUndefined();
			expect(made.described).toBeNull();
		}
	);

	it("the instance keeps the members as it holds them after the rows", async () => {
		expect(api.w).toBe(1);
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a closing the run makes reports its members as a plain object does (#1601) — $name", ({ config }) => {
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
		["freeze", "a namespace a nested run froze reports its member unwritable", NS_PATH, "ns"],
		["seal", "a namespace a nested run sealed reports its member as it holds it", NS_PATH, "ns"],
		["preventExtensions", "a namespace a nested run made non-extensible takes no new key", NS_PATH, "ns"]
	])("%s: %s", async (kind, _, memberPath, ___place) => {
		const made = await FLOWS.runInRun(api, async () => {
			const wrote = await api.m.set(memberPath, 5);
			// `closeAt` and `takesNewKey` take the member's own path: their `walk` answers the holder of that member.
			const closed = await api.m.closeAt(memberPath, kind);
			const described = await api.m.desc(memberPath);
			const newKey = await api.m.takesNewKey(memberPath, "fresh");
			return { wrote, closed, described, newKey };
		});
		expect(made.wrote.outcome).toBe("ok");
		expect(made.closed).toBe("ok");
		if (kind === "freeze") {
			expect(made.described).toEqual({ value: 5, writable: false, enumerable: true, configurable: false, hasGet: false, hasSet: false });
		} else if (kind === "seal") {
			expect(made.described).toEqual({ value: 5, writable: true, enumerable: true, configurable: false, hasGet: false, hasSet: false });
		} else {
			// `preventExtensions` takes no new key and changes no member's attributes, as on an object.
			expect(made.described).toEqual({ value: 5, writable: true, enumerable: true, configurable: true, hasGet: false, hasSet: false });
		}
		expect(made.newKey).toBe("TypeError");
	});

	it.each([
		["freeze", "a root a run froze is refused, and the root stays as it is"],
		["seal", "a root a run sealed is refused, and the root stays as it is"],
		["preventExtensions", "a root a run made non-extensible is refused, and the root stays as it is"]
	])("%s on the root: %s", async (kind, _) => {
		const made = await FLOWS.run(api, async () => {
			const wrote = await api.m.set(["w"], 5);
			const closed = await api.m.closeSelf(kind);
			const described = await api.m.desc(["w"]);
			const newKey = await api.m.takesNewKey([], "fresh");
			return { wrote, closed, described, newKey };
		});
		expect(made.wrote.outcome).toBe("ok");
		// The shared `self` is every module's to read and no module's to close: the closing is refused, and the root
		// keeps the members it holds and its extensibility, as it does outside the run.
		expect(made.closed).toBe("TypeError");
		expect(made.described).toEqual({ value: 5, writable: true, enumerable: true, configurable: true, hasGet: false, hasSet: false });
		expect(made.newKey).toBe("ok");
	});

	it("the instance keeps the members as it holds them after the rows", async () => {
		expect(api.w).toBe(1);
		expect(api.ns.x).toBe(1);
	});
});

describe.each(CONFIGS)(
	"Context > a definition over a member the host holds fixed is decided as on an object (#1601) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
			// The namespace holds its fixed members from its content (see seedFixed): a node's wrapper takes no fixed
			// definition of the host's after it stands — an accessor's least of all — so the members the host holds
			// fixed there stand on the object before it is `self.ns`. The root's the api takes as the host's own.
			await api.m.seedFixed();
			const accessor = { value: 1 };
			Object.defineProperty(api, "fw", { value: 1, writable: true, enumerable: true, configurable: false });
			Object.defineProperty(api, "fro", { value: 1, writable: false, enumerable: true, configurable: false });
			Object.defineProperty(api, "fa", {
				get: () => accessor.value,
				set: (v) => {
					accessor.value = v;
				},
				enumerable: true,
				configurable: false
			});
			Object.defineProperty(api, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
			Object.defineProperty(api, "acc", {
				get: () => accessor.value,
				set: (v) => {
					accessor.value = v;
				},
				enumerable: true,
				configurable: true
			});
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		const FIXED_PATHS = [
			["root", ["fw"]],
			["root", ["fro"]],
			["root", ["fa"]],
			["namespace", ["ns", "fw"]],
			["namespace", ["ns", "fro"]],
			["namespace", ["ns", "fa"]]
		];
		/**
		 * What a definition module code makes through `self` answers at the member's place: at the namespace the member's
		 * own sources decide it, as on an object. At the root the shared `self` is refused one naming the member fixed —
		 * it is every module's to read and no run's to hold a member fixed on — whatever the member that stands takes.
		 * @param {string[]} memberPath - The member's path.
		 * @param {string} expected - What the namespace answers.
		 * @returns {string} What the definition answers at the place.
		 */
		const fixedDefineAnswer = (memberPath, expected) => (memberPath.length === 1 ? "TypeError" : expected);

		it.each(
			FIXED_PATHS.filter(([place]) => place === "root").flatMap((path) =>
				everyFlowOn([path]).map(([flowName, shape, flow]) => [flowName, shape, flow, path])
			)
		)(
			"in %s, a read-only definition with another value over the %s member the host holds fixed is refused",
			async (_flowName, _shape, flow, [_, memberPath]) => {
				const made = await flow(api, async () => {
					const defined = await api.m.def(memberPath, { value: 5, writable: false, enumerable: true, configurable: false });
					const readNow = await api.m.read(memberPath);
					return { defined, readNow };
				});
				// The shared `self` is every module's to read and no run's to hold a member of the host's fixed: the
				// definition naming the member fixed is refused outright, and the member keeps the value it holds.
				expect(made.defined).toBe("TypeError");
				expect(made.readNow).toBe(1);
			}
		);
		// At the namespace the same definition is decided against the member as the node's version records report it:
		// every member they keep is answered configurable, so a member the content holds fixed stands configurable to
		// the run until a run of its own fixes it — a definition naming another value then takes as on an object over
		// a configurable member, and nothing of it reaches the instance. The member a run fixes itself is decided the
		// same way, by the rows here and by the rows for a member a run made fixed below.
		//
		// Each flow fixes a member of its own: a member one run fixes stays fixed on the shell the later runs read
		// through, so a member an earlier flow fixed would refuse the fixing here.
		const RUN_FIXED_OF = {
			run: "fa",
			"a full scope": "fb",
			"a run nested in a run": "fc",
			"a full scope nested in a run": "fd"
		};
		const runFixedOn = (prefix) =>
			everyFlowOn([["namespace", ["ns", "x"]]]).map(([flowName, shape, flow]) => [
				flowName,
				shape,
				flow,
				["ns", prefix + RUN_FIXED_OF[flowName]]
			]);

		// Not covered here: in a run or full scope nested in a run, a run's first fixed definition of a new member of
		// a node.
		it.each(runFixedOn("r").filter(([flowName]) => !flowName.endsWith("nested in a run")))(
			"in %s, a read-only definition with another value over the namespace member the run made fixed is refused",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const fixed = await api.m.def(memberPath, { value: 1, writable: false, enumerable: true, configurable: false });
					const defined = await api.m.def(memberPath, { value: 5, writable: false, enumerable: true, configurable: false });
					const readNow = await api.m.read(memberPath);
					return { fixed, defined, readNow };
				});
				// The member the run's own fixing definition holds stands read-only in the record: a definition naming
				// another value is refused, as on an object holding it so — the shell holds the member the run fixed,
				// and the refusal answers as the engine's TypeError (#1601).
				expect(made.fixed).toBe("ok");
				expect(made.defined).toBe("TypeError");
				expect(made.readNow).toBe(1);
			}
		);

		it.each(runFixedOn("rw"))(
			"in %s, a definition with another value over the namespace member the run made fixed writable takes",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const fixed = await api.m.def(memberPath, { value: 1, writable: true, enumerable: true, configurable: false });
					const defined = await api.m.def(memberPath, { value: 5, writable: false, enumerable: true, configurable: false });
					const readNow = await api.m.read(memberPath);
					const wrote = await api.m.set(memberPath, 9);
					return { fixed, defined, readNow, outcome: wrote.outcome, seen: wrote.seen };
				});
				// A member the run fixed and holds writable takes a definition naming another value and lowering the
				// writability, as on an object holding it so: the value changes and the member stands non-writable, and
				// the assignment after it is refused (#1601).
				expect(made.fixed).toBe("ok");
				expect(made.defined).toBe("ok");
				expect(made.readNow).toBe(5);
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(5);
			}
		);

		it.each(
			everyFlowOn([
				["root", ["fw"]],
				["namespace", ["ns", "fw"]]
			])
		)(
			"in %s, a partial fixed definition over the %s member the host holds fixed writable takes",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const defined = await api.m.def(memberPath, { writable: true, configurable: false });
					const readNow = await api.m.read(memberPath);
					const wrote = await api.m.set(memberPath, 9);
					return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen };
				});
				expect(made.defined).toBe(fixedDefineAnswer(memberPath, "ok"));
				expect(made.readNow).toBe(1);
				// The write answers on the member that stands: at the root the definition was refused, so the host's fixed
				// writable member takes the assignment, as it does outside the run.
				expect(made.outcome).toBe("ok");
				expect(made.seen).toBe(9);
			}
		);

		it.each(
			everyFlowOn([
				["root", ["fw"]],
				["namespace", ["ns", "fw"]]
			])
		)(
			"in %s, a full fixed definition over the %s member the host holds fixed writable takes",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const defined = await api.m.def(memberPath, { value: 1, writable: true, enumerable: true, configurable: false });
					const readNow = await api.m.read(memberPath);
					return { defined, readNow };
				});
				expect(made.defined).toBe(fixedDefineAnswer(memberPath, "ok"));
				expect(made.readNow).toBe(1);
			}
		);

		it.each(
			everyFlowOn([
				["root", ["fw"]],
				["namespace", ["ns", "fw"]]
			])
		)(
			"in %s, a definition that lowers the writability over the %s member the host holds fixed writable takes",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const defined = await api.m.def(memberPath, { writable: false });
					const readNow = await api.m.read(memberPath);
					const wrote = await api.m.set(memberPath, 9);
					return { defined, readNow, outcome: wrote.outcome, seen: wrote.seen };
				});
				// The definition names no configurability, so the shared `self` at the root takes it as any other: a
				// definition that lowers the writability takes over a member that stands fixed writable, as on an object.
				expect(made.defined).toBe("ok");
				expect(made.readNow).toBe(1);
				expect(made.outcome).toBe("TypeError");
				expect(made.seen).toBe(1);
			}
		);

		it.each(
			everyFlowOn([
				["root", ["fw"]],
				["namespace", ["ns", "fw"]]
			])
		)(
			"in %s, the descriptor after a write on the %s member the host holds fixed writable reads, as on an object",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const wrote = await api.m.set(memberPath, 9);
					const described = await api.m.descriptor(memberPath);
					return { outcome: wrote.outcome, seen: wrote.seen, described };
				});
				// The write is answered as the member that stands takes it, and the description after it reads the member
				// the write left, with no proxy invariant error answering a read of it (#1497): the value is the write's
				// and the member stays writable. The member the record holds fixed stands so to the write rules; the
				// descriptor read through the module's `self` reports every member configurable (the self's own target
				// holds none of the members, so a fixed one cannot be reported there), and the run view reports it fixed
				// from the shell it holds it on.
				expect(made.outcome).toBe("ok");
				expect(made.seen).toBe(9);
				expect(made.described).toEqual({
					kind: "data",
					value: 9,
					writable: true,
					enumerable: true,
					configurable: true,
					hasGet: false,
					hasSet: false
				});
			}
		);

		it.each(
			everyFlowOn([
				["root", ["ro"]],
				["namespace", ["ns", "ro"]],
				["root", ["acc"]],
				["namespace", ["ns", "acc"]]
			])
		)(
			"in %s, the run's fixing definition over the %s member the host holds configurable takes",
			async (_flowName, _shape, flow, memberPath) => {
				const made = await flow(api, async () => {
					const defined = await api.m.def(memberPath, { configurable: false });
					const readNow = await api.m.read(memberPath);
					return { defined, readNow };
				});
				expect(made.defined).toBe(fixedDefineAnswer(memberPath, "ok"));
				expect(made.readNow).toBe(1);
			}
		);

		it("a sloppy write to the fixed read-only root member a rule denies answers PERMISSION_DENIED", async () => {
			const denied = await slothlet({
				...CONFIGS[0].config,
				base: BASE,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [{ caller: "m.setCodeSloppy", target: "fro:write", effect: "deny" }]
				}
			});
			try {
				await denied.m.seed();
				// The member the host holds read-only: the write rule denies writing it, so the module's sloppy write
				// meets the deny before the member's own refusal answers.
				Object.defineProperty(denied, "fro", { value: 1, writable: false, enumerable: true, configurable: false });
				const made = await denied.slothlet.context.run({}, async () => {
					const wrote = await denied.m.setCodeSloppy(["fro"], 9);
					return { outcome: wrote.outcome, seen: wrote.seen };
				});
				expect(made.outcome).toBe("PERMISSION_DENIED");
				expect(made.seen).toBe(1);
			} finally {
				await denied?.slothlet.shutdown();
			}
		});

		it("the instance keeps the fixed members as it holds them after the rows", async () => {
			expect(Object.getOwnPropertyDescriptor(api, "fw")?.configurable).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, "fro")?.configurable).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, "fa")?.configurable).toBe(false);
			expect(api.fw).toBe(1);
			expect(api.fro).toBe(1);
			expect(api.fa).toBe(1);
		});
	}
);

describe.each(CONFIGS)(
	"Context > the run's record for a key stays one entry however many writes it makes (#1601) — $name",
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

		it("a thousand writes to a member leave one layer for it at the root and in the namespace", async () => {
			const made = await FLOWS.run(api, async () => {
				const rootSeen = await api.m.setMany(["w"], 1000);
				const nsSeen = await api.m.setMany(["ns", "x"], 1000);
				const sl = resolveWrapper(api.m.seed).____slothlet;
				const record = sl.contextManager.tryGetContext(sl.instanceID)?.[RUN_COPY];
				const run = record?.[RUN_SELF];
				const rootLayers = run?.writes?.get("");
				const nsLayers = run?.writes?.get("ns");
				return { rootSeen, nsSeen, rootLayers, nsLayers };
			});
			expect(made.rootSeen).toBe(999);
			expect(made.nsSeen).toBe(999);
			expect(made.rootLayers?.size).toBe(1);
			expect(made.rootLayers?.get("w")?.descriptor).toEqual({ value: 999, writable: true, enumerable: true, configurable: true });
			expect(made.nsLayers?.size).toBe(1);
			expect(made.nsLayers?.get("x")?.descriptor).toEqual({ value: 999, writable: true, enumerable: true, configurable: true });
		});

		it("a thousand definitions leave one layer for the member", async () => {
			const made = await FLOWS.run(api, async () => {
				for (let index = 0; index < 1000; index++)
					await api.m.def(["w"], { value: index, writable: true, enumerable: true, configurable: true });
				const sl = resolveWrapper(api.m.seed).____slothlet;
				const record = sl.contextManager.tryGetContext(sl.instanceID)?.[RUN_COPY];
				const run = record?.[RUN_SELF];
				const rootLayers = run?.writes?.get("");
				return { rootLayers };
			});
			expect(made.rootLayers?.size).toBe(1);
			expect(made.rootLayers?.get("w")?.descriptor).toEqual({ value: 999, writable: true, enumerable: true, configurable: true });
		});
	}
);

describe.each(CONFIGS)("Context > a nested run's definition stays in the nested run (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("the attribute definition a nested run makes over a member the outer run made is the nested run's: the nested run reads it and the outer run keeps its own", async () => {
		const made = await outerThenNested(
			api,
			"run",
			() => api.m.def(["ns", "k"], { writable: true }),
			async () => {
				const defined = await api.m.def(["ns", "k"], { writable: false });
				return { defined, desc: await api.m.desc(["ns", "k"]) };
			},
			() => api.m.desc(["ns", "k"])
		);
		expect(made.outer).toBe("ok");
		expect(made.inner.defined).toBe("ok");
		// The nested run has the member read-only, and the outer run keeps it writable.
		expect(made.inner.desc.writable).toBe(false);
		expect(made.seen.writable).toBe(true);
	});

	it("the value a nested run defines stays in the nested run: the nested run reads it and the outer run keeps the value it defined", async () => {
		const made = await outerThenNested(
			api,
			"run",
			() => api.m.def(["ns", "k"], { writable: true }),
			async () => {
				const defined = await api.m.def(["ns", "k"], { value: 382 });
				return { defined, seen: await api.m.read(["ns", "k"]) };
			},
			() => api.m.read(["ns", "k"])
		);
		expect(made.outer).toBe("ok");
		expect(made.inner.defined).toBe("ok");
		expect(made.inner.seen).toBe(382);
		expect(made.seen).toBeUndefined();
	});
});

describe.each(CONFIGS)("Context > a definition on the instance's array in a run reaches the run's copy (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		await api.m.seedShapes();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a definition of length takes on the run's copy: the later element reads undefined and the keys shrink", async () => {
		const made = await FLOWS.run(api, async () => {
			const defined = await api.m.def(["ns", "arr", "length"], { value: 1 });
			return { defined, one: await api.m.read(["ns", "arr", "1"]), keys: await api.m.keysOf(["ns", "arr"]) };
		});
		expect(made.defined).toBe("ok");
		expect(made.one).toBeUndefined();
		expect(made.keys).toEqual(["0"]);
	});

	it("after a push, the same definition of length leaves a later read answering as the copy does", async () => {
		const made = await FLOWS.run(api, async () => {
			await api.m.pushArr(["ns", "arr"]);
			const defined = await api.m.def(["ns", "arr", "length"], { value: 1 });
			return { defined, one: await api.m.read(["ns", "arr", "1"]) };
		});
		expect(made.defined).toBe("ok");
		expect(made.one).toBeUndefined();
	});

	it("a definition naming no value over a member of the array makes it read-only on the run's copy", async () => {
		const made = await FLOWS.run(api, async () => {
			await api.m.def(["ns", "arr", "k"], { writable: true });
			const second = await api.m.def(["ns", "arr", "k"], { writable: false });
			return { second, desc: await api.m.desc(["ns", "arr", "k"]) };
		});
		expect(made.second).toBe("ok");
		expect(made.desc.writable).toBe(false);
	});

	it("three runs inside each other, a full definition after a partial one is accepted, as on a plain array", async () => {
		const made = await api.slothlet.context.run({}, async () => {
			const outer = await api.m.def(["ns", "arr", "k"], { value: 1, writable: true, enumerable: true, configurable: true });
			const inner = await api.slothlet.context.run({}, async () => {
				const middle = await api.m.def(["ns", "arr", "k"], { enumerable: false });
				const innermost = await api.slothlet.context.run({}, () =>
					api.m.def(["ns", "arr", "k"], { value: 2, writable: true, enumerable: true, configurable: true })
				);
				return { middle, innermost };
			});
			return { outer, inner };
		});
		expect(made.outer).toBe("ok");
		expect(made.inner.middle).toBe("ok");
		expect(made.inner.innermost).toBe("ok");
	});
});

describe.each(CONFIGS)(
	"Context > a change made outside after the run opened does not refuse the run's write (#1601) — $name",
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

		it("the host makes x read-only while the run is open: the run's write takes and the run's descriptor still says writable", async () => {
			const made = await api.slothlet.context.run({}, async () => {
				Object.defineProperty(api, "x", { value: 1, writable: false });
				const wrote = await api.m.set(["x"], 9);
				return { ...wrote, desc: await api.m.desc(["x"]) };
			});
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
			expect(made.desc.writable).toBe(true);
		});
	}
);

describe.each(CONFIGS)(
	"Context > a nested run's repeated definition of a fixed member holds for its writes (#1601) — $name",
	({ config }) => {
		let api;
		const EXTRA = path.join(ROOT, "extra");

		beforeAll(async () => {
			mkdirSync(EXTRA, { recursive: true });
			writeFileSync(path.join(EXTRA, "e.mjs"), 'export function e() {\n\treturn "e";\n}\n');
			api = await slothlet({
				...config,
				base: BASE,
				silent: true,
				api: { ...config.api, mutations: { ...config.api?.mutations, add: true } }
			});
			await api.m.seed();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it("the nested run's write to the member the outer run made fixed throws, also when an add the module makes gives the run its own tree", async () => {
			const made = await outerThenNested(
				api,
				"run",
				() => api.m.def(["ns", "k"], { enumerable: false }),
				async () => {
					// The nested run's own definition of the member first, then the add the module makes in its own
					// call — it gives the nested run its own tree — and the write in its own call after it: the outer
					// run's partial definition stands for the nested run still — the member took the defaults a new
					// member takes, not writable — so the write throws, as on a plain object.
					const defined = await api.m.def(["ns", "k"], { enumerable: false });
					const added = await api.m.mirror((self) => self.slothlet.api.add("extra", EXTRA));
					const steps = await api.m.mirror((self) => {
						const wrote = step(() => {
							self.ns.k = 5;
						});
						return { wrote, seen: self.ns.k };
					});
					return { defined, added, ...steps };
				},
				() => api.m.desc(["ns", "k"])
			);
			expect(made.outer).toBe("ok");
			expect(made.inner.wrote).toBe("TypeError");
		});
	}
);

describe.each(CONFIGS)("Context > a member a run makes non-enumerable leaves the JSON and the keys (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		await api.m.seedShapes();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("an accessor the run defined enumerable and then made non-enumerable is not listed", async () => {
		const made = await FLOWS.run(api, async () => {
			const first = await api.m.def(["ns", "inner", "g"], { get: () => 4, enumerable: true, configurable: true });
			const second = await api.m.def(["ns", "inner", "g"], { enumerable: false });
			return { first, second, json: await api.m.json(["ns", "inner"]), keys: await api.m.keysOf(["ns", "inner"]) };
		});
		expect(made.first).toBe("ok");
		expect(made.second).toBe("ok");
		// The member stands non-enumerable: no serialization lists it. The view's JSON listed it with its value,
		// and the keys listed it too — the member's attributes were asked in the wrong order, in the JSON's shape
		// and in the keys' one alike (#1601).
		expect(made.json).toBe('{"held":1}');
		expect(made.keys).toEqual(["held"]);
	});
});

describe.each(CONFIGS)("Context > a dotted name at the root of self is kept as the name it is given (#1601) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/** The flows the root dotted-name rows write in: a run, and a run nested in one of either kind. */
	const ROOT_FLOWS = [
		["a run", FLOWS.run],
		["a run nested in a run", FLOWS.runInRun],
		["a full scope nested in a run", FLOWS.fullInRun]
	];

	it.each(ROOT_FLOWS)("in %s, a definition of the dotted name at the root keeps the literal key", async (_name, flow) => {
		const made = await flow(api, async () => {
			const defined = await api.m.defRootKey("ns.dotted", { value: 5, writable: true, enumerable: true, configurable: true });
			return { defined, read: await api.m.rootKey("ns.dotted") };
		});
		expect(made.defined).toBe("ok");
		expect(made.read.seen).toBe(5);
		expect(made.read.held).toBe(true);
	});
});

describe.each(CONFIGS)(
	"Context > the nested run's opening decides a write the outer run changed after it opened (#1601) — $name",
	({ config }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.m.seed();
			await api.m.seedDotted();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/** The holders the rows write at: a root member, a member of the namespace's object, a member of the instance. */
		const OPENED_HOLDERS = [
			["a root member", [], "z1"],
			["a member of the namespace's object", ["ns"], "inner"],
			["a member of the instance", ["inst"], "v"]
		];

		it.each(OPENED_HOLDERS)(
			"the outer run makes %s read-only while the nested run is open: the nested write takes",
			async (_shape, holder, member) => {
				const made = await api.slothlet.context.run({}, async () => {
					await api.m.setKey(holder, member, 1);
					let go;
					const gate = new Promise((resolve) => {
						go = resolve;
					});
					const inner = api.slothlet.context.run({}, async () => {
						await gate;
						return await api.m.setKey(holder, member, 9);
					});
					await api.m.defKey(holder, member, { value: 1, writable: false, enumerable: true, configurable: true });
					go();
					return await inner;
				});
				expect(made.outcome).toBe("ok");
				expect(made.seen).toBe(9);
			}
		);
	}
);

describe.each(
	["eager", "lazy"].flatMap((mode) =>
		[
			["no permissions", {}],
			["permissions off", { permissions: { mode: "off" } }],
			["permissions disabled", { permissions: { mode: "disabled" } }],
			["permissions on", { permissions: { mode: "on", policy: "allow", rules: [{ caller: "d.**", target: "**:write", effect: "allow" }] } }]
		].map(([label, permissions]) => [`${mode}, ${label}`, { mode, ...permissions }])
	)
)("Context > a nested run's definition on a value the outer run stored leaves the member readable (#1601) — %s", (_name, config) => {
	const DIR = path.join(ROOT, "stored-definition");

	beforeAll(() => {
		mkdirSync(DIR, { recursive: true });
		writeFileSync(
			path.join(DIR, "d.mjs"),
			[
				'import { self } from "@cldmv/slothlet/runtime";',
				"export const f = Object.assign(function f() { return 1; }, { n: 1 });",
				"export const box = { n: 1 };",
				"export const arr = [1];",
				"const VALUES = { function: () => () => 6, object: () => ({ k: 1 }), array: () => [1, 2], primitive: () => 9 };",
				"const show = (get) => {",
				"\ttry {",
				"\t\tconst value = get();",
				'\t\treturn typeof value === "function" ? `fn:${value()}` : (JSON.stringify(value) ?? "undefined");',
				"\t} catch (error) {",
				"\t\treturn error.constructor.name + (/'(\\w+)' on proxy/.exec(error.message)?.[1] ?? \"\");",
				"\t}",
				"};",
				"const OWN = { ownBox: () => ({ n: 1 }), ownArr: () => [1] };",
				"export function put(source) {",
				"\tself.x = Object.hasOwn(OWN, source) ? OWN[source]() : self.d[source];",
				"}",
				"export function define(key, kind, configurable) {",
				"\treturn show(() => {",
				"\t\tObject.defineProperty(self.x, key, { value: VALUES[kind](), writable: false, enumerable: true, configurable });",
				'\t\treturn "made";',
				"\t});",
				"}",
				"export function look(key) {",
				"\treturn [",
				"\t\tshow(() => self.x[key]),",
				"\t\tshow(() => self.x[key]),",
				"\t\tshow(() => Object.getOwnPropertyDescriptor(self.x, key)?.value),",
				"\t\tshow(() => Object.keys(self.x).includes(key))",
				'\t].join(",");',
				"}",
				""
			].join("\n")
		);
	});

	/** What the four reads of a member answer when it holds nothing, and when it holds the host's own 1. */
	const ABSENT = "undefined,undefined,undefined,false";
	const HOST_ONE = "1,1,1,true";

	/** What the four reads answer once the member holds the defined value: a function is read and called. */
	const DEFINED = {
		function: "fn:6,fn:6,fn:6,true",
		object: '{"k":1},{"k":1},{"k":1},true',
		array: "[1,2],[1,2],[1,2],true",
		primitive: "9,9,9,true"
	};

	it.each([
		["a function", "f", "a new", "ob"],
		["a function", "f", "an existing", "n"],
		["an object", "box", "a new", "ob"],
		["an object", "box", "an existing", "n"],
		["an array", "arr", "a new", "ob"],
		["an array", "arr", "another new", "n"],
		["an object of the run's own", "ownBox", "a new", "ob"],
		["an object of the run's own", "ownBox", "an existing", "n"],
		["an array of the run's own", "ownArr", "a new", "ob"],
		["an array of the run's own", "ownArr", "another new", "n"]
	])("on a stored member holding %s (%s), a definition of %s member reads in both runs", async (_holds, source, _which, key) => {
		const made = {};
		const expected = {};
		for (const kind of Object.keys(DEFINED)) {
			for (const configurable of [false, true]) {
				// The node's exports the outer run stored: its own read of them never shows the nested definition.
				const exported = source === "box" || source === "arr";
				const before = source === "box" && key === "n" ? HOST_ONE : ABSENT;
				// With permissions on, a definition that fixes an object, array or function on a node is refused; on a
				// stored function or an object of the run's own it is left out.
				const refused = config.permissions?.mode === "on" && !configurable && kind !== "primitive";
				if (refused && !exported) continue;
				const api = await slothlet({ ...config, base: DIR, silent: true, api: { mutations: { freeze: true } } });
				const cell = `${kind}, configurable ${configurable}`;
				const answers = await api.slothlet.context.run({}, async () => {
					await api.d.put(source);
					const inner = await api.slothlet.context.run({}, async () => ({
						defined: await api.d.define(key, kind, configurable),
						inner: await api.d.look(key)
					}));
					return { ...inner, outer: await api.d.look(key) };
				});
				await api.slothlet.shutdown();
				made[cell] = { inner: answers.inner };
				expected[cell] = { inner: refused ? before : DEFINED[kind] };
				// The definition is made wherever it leaves the member configurable, and on a stored function or an
				// object of the run's own for any value but a function; the other cells' own answer is left out.
				if (refused || configurable || (!exported && kind !== "function")) {
					made[cell].defined = answers.defined;
					expected[cell].defined = refused ? "SlothletTypeError" : '"made"';
				}
				// The outer run's read of a stored function or of an object of the run's own is left out: the nested
				// run shares the value itself.
				if (exported) {
					made[cell].outer = answers.outer;
					expected[cell].outer = before;
				}
			}
		}
		expect(made).toEqual(expected);
	});
});
