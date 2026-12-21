/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-run-view.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T23:15:52-08:00 (1797837352)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a run made writable again takes the write, and a nested run takes the write an
 * outer run unlocked (#1493).
 *
 * @description
 * When the host makes a member of the api read-only (`Object.defineProperty(api, "w", { writable: false })`)
 * but leaves it configurable, module code inside a flow can define it `{ writable: true }` on `self`, and the
 * assignment then succeeds — the run reads the new value, and the instance keeps the member as it holds it.
 * The same holds when the definition and the assignment fall to different runs: the outer flow defines the
 * member writable, and the run opened in it takes the write — strict or sloppy — because what the outer run's
 * record holds the member with is what the inner run's write answers. The holds across three runs too: the
 * inner run writes what the middle run unlocked, whatever the outer one holds.
 *
 * Fixture (written at run time): one module holding `w` (a primitive), with probe leaves defining a member on
 * `self`, assigning to it, and reading what it reads back.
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
 * The flows a write inside a run can take: a run, a full-isolation scope, a run nested in a run, and a
 * full-isolation scope nested in a run.
 * @type {Record<string, function(object, Function): Promise<*>>}
 */
const FLOWS = {
	run: (api, fn) => api.slothlet.context.run({}, fn),
	fullScope: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }),
	runInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, fn)),
	fullInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn }))
};

/** The root member path the rows write at. */
const ROOT_PATH = ["w"];

/**
 * Define a member on `self` inside a flow, then assign to it: the definition and the assignment both run as
 * module code of the flow.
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

/**
 * Define the member in the outer flow, then write it in the nested flow: what the outer run's record holds the
 * member with is what the inner run's write answers.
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
 * Define the member writable in the middle run of three, then write it in the inner one: the middle run's
 * unlock is what the inner run's write answers.
 * @param {object} api - The instance.
 * @param {Function} [write] - The write leaf the inner run calls, taking the path and the value.
 * @returns {Promise<{defined: string, outcome: string, seen: *}>} What the runs made.
 */
const middleDefineInnerWrite = (api, write = null) =>
	api.slothlet.context.run({}, () =>
		api.slothlet.context.run({}, async () => {
			const defined = await api.m.def(ROOT_PATH, { writable: true });
			return api.slothlet.context.run({}, async () => {
				const wrote = write ? await write(ROOT_PATH, 9) : await api.m.set(ROOT_PATH, 9);
				return { defined, outcome: wrote.outcome, seen: wrote.seen };
			});
		})
	);

/** The nested flows a write through a run opened in another one takes. */
const NESTED_FLOWS = [
	["a run nested in a run", FLOWS.runInRun],
	["a full scope nested in a run", FLOWS.fullInRun]
];

/** The nested flows on the member paths: the flow's name, the shape, the flow, then the member path. */
const nestedFlowOn = (paths) =>
	NESTED_FLOWS.flatMap(([flowName, flow]) => paths.map(([shape, memberPath]) => [flowName, shape, flow, memberPath]));

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "m.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"/** The module's own members of `self`: `w`, a primitive, and `ns`, a namespace holding `x`. */",
			"export function seed() {",
			"\tself.w = 1;",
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
			"/** A non-strict assignment to the member at `parts`, with the outcome and what it reads back. */",
			"export function setSloppy(parts, value) {",
			'\tnew Function("at", "key", "value", "at[key] = value;")(walk(self, parts), parts[parts.length - 1], value);',
			'\treturn { outcome: "ok", seen: read(parts) };',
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
		// The host makes `w` read-only, the way it does: still configurable, so a run's own definition of it can
		// answer as writable without the instance changing.
		Object.defineProperty(api, "w", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each([["root", ROOT_PATH]])(
		"in a run, the run's definition of the %s member makes the assignment succeed",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.run, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([["root", ROOT_PATH]])(
		"in a full scope, the run's definition of the %s member makes the assignment succeed",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.fullScope, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([["root", ROOT_PATH]])(
		"in a run nested in a run, the run's definition of the %s member makes the assignment succeed",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.runInRun, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each([["root", ROOT_PATH]])(
		"in a full scope nested in a run, the run's definition of the %s member makes the assignment succeed",
		async (_shape, memberPath) => {
			const made = await defineAndWrite(FLOWS.fullInRun, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it("the instance keeps the member as it holds it after the taken writes", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
	});
});

describe.each(CONFIGS)("Context > a nested run takes the write the outer run unlocked (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "w", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(nestedFlowOn([["root", ROOT_PATH]]))(
		"in %s, the inner strict assignment to the %s member takes it",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await outerDefineInnerWrite(flow, api, memberPath, { writable: true }, 9);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it.each(nestedFlowOn([["root", ROOT_PATH]]))(
		"in %s, the inner sloppy assignment to the %s member takes it",
		async (_flowName, _shape, flow, memberPath) => {
			const made = await outerDefineInnerWrite(flow, api, memberPath, { writable: true }, 9, api.m.setSloppy);
			expect(made.defined).toBe("ok");
			expect(made.outcome).toBe("ok");
			expect(made.seen).toBe(9);
		}
	);

	it("the instance keeps the member as it holds it after the taken writes", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
	});
});

describe.each(CONFIGS)("Context > the inner run of three takes the write the middle run unlocked (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
		Object.defineProperty(api, "w", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("in the inner run of three, the strict assignment to the root member the middle run unlocked takes it", async () => {
		const made = await middleDefineInnerWrite(api);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it("in the inner run of three, the sloppy assignment to the root member the middle run unlocked takes it", async () => {
		const made = await middleDefineInnerWrite(api, api.m.setSloppy);
		expect(made.defined).toBe("ok");
		expect(made.outcome).toBe("ok");
		expect(made.seen).toBe(9);
	});

	it("the instance keeps the member as it holds it after the taken writes", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
	});
});

/**
 * Make each definition in order on the member at `memberPath`, then assign to it, all in one flow.
 * @param {Function} flow - The flow taking the function.
 * @param {object} api - The instance.
 * @param {string[]} memberPath - The member's path.
 * @param {object[]} descriptors - The definitions, in order.
 * @param {*} value - The value assigned.
 * @returns {Promise<{outcome: string}>} What the flow made.
 */
const defineEachAndWrite = (flow, api, memberPath, descriptors, value) =>
	flow(api, async () => {
		for (const descriptor of descriptors) {
			const defined = await api.m.def(memberPath, descriptor);
			if (defined !== "ok") return { outcome: defined };
		}
		const wrote = await api.m.set(memberPath, value);
		return { outcome: wrote.outcome };
	});

/**
 * The same steps on a plain object, which is what the flow's answer is held to.
 * @param {string[]} memberPath - The member's path.
 * @param {object[]} descriptors - The definitions, in order.
 * @param {*} value - The value assigned.
 * @returns {{outcome: string}} What plain JavaScript answers.
 */
const plainTwin = (memberPath, descriptors, value) => {
	const holder = { w: 1, ns: { x: 1 } };
	let at = holder;
	for (const key of memberPath.slice(0, -1)) at = at[key];
	const key = memberPath[memberPath.length - 1];
	for (const descriptor of descriptors) Object.defineProperty(at, key, descriptor);
	try {
		at[key] = value;
		return { outcome: "ok" };
	} catch (error) {
		return { outcome: error.constructor.name };
	}
};

const MEMBER_PATHS = [
	["root", ["w"]],
	["namespace", ["ns", "x"]]
];

describe.each(CONFIGS)("Context > a write a run makes follows what its definitions of the member hold (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.m.seed();
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	describe.each(Object.entries(FLOWS))("in %s", (flowName, flow) => {
		it.each(MEMBER_PATHS)("a definition naming writable: false refuses the assignment to the %s member", async (_shape, memberPath) => {
			const descriptors = [{ writable: false }];
			expect(await defineEachAndWrite(flow, api, memberPath, descriptors, 9)).toEqual(plainTwin(memberPath, descriptors, 9));
		});

		// A single run's write at the root does not run an accessor's setter at all, with or without the definition that
		// follows (filed apart); the nested runs' do, and so does a namespace member's in every flow.
		it.each(flowName.endsWith("InRun") ? MEMBER_PATHS : MEMBER_PATHS.filter(([shape]) => shape !== "root"))(
			"an accessor followed by a definition naming only enumerable still runs the setter for the %s member",
			async (_shape, memberPath) => {
				const run = [];
				const twin = [];
				const make = (calls) => [
					{
						get: () => 5,
						set: (value) => {
							calls.push(value);
						},
						configurable: true
					},
					{ enumerable: true }
				];
				const made = await defineEachAndWrite(flow, api, memberPath, make(run), 9);
				expect(made).toEqual(plainTwin(memberPath, make(twin), 9));
				expect(run).toEqual(twin);
				expect(run).toEqual([9]);
			}
		);
	});
});
