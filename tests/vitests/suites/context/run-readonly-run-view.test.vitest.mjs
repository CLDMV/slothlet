/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-run-view.test.vitest.mjs
 *	@Date: 2026-12-18T13:16:19-08:00 (1797628579)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:27:23-08:00 (1797629243)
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
 * Fixture (written at run time): one module holding `w`, `x` and `ns` (with `ns.x`), with probe
 * leaves defining a member on `self`, assigning to it and reading it back.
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
const defineAndWrite = (flow, api, path, descriptor, value) =>
	flow(api, async () => {
		const defined = await api.m.def(path, descriptor);
		const wrote = await api.m.set(path, value);
		return { defined, outcome: wrote.outcome, seen: wrote.seen };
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
