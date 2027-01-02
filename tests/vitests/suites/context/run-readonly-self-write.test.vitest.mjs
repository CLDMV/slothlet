/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-readonly-self-write.test.vitest.mjs
 *	@Date: 2026-12-17T23:02:25-08:00 (1797577345)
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
 * @fileoverview Assigning to a read-only member of `self` throws inside a run and a full-isolation
 * scope, as it does everywhere else (#1493).
 *
 * @description
 * When the host makes `api.w` read-only (`Object.defineProperty(api, "w", { writable: false })`), a
 * strict-mode `self.w = value` in module code throws a TypeError outside a run and in a partially
 * isolated scope, as on a plain object. Inside `api.slothlet.context.run()` and a fully isolated
 * scope (`scope({ isolation: "full" })`), the same assignment threw nothing: the run's root write
 * was kept in the run's own record without the writability refusal the member gets anywhere else.
 * The assignment throws a TypeError in strict code in every place, as it does on a plain object
 * with a non-writable property — for any value, including the member's own — and the run keeps
 * none of it: the member the instance holds is unchanged afterwards. The same holds on a frozen
 * api, where writing a member's own node back to it (`const o = self.w; self.w = o`) threw nothing
 * in a run while writing any other value threw, where plain JavaScript throws for both.
 *
 * Fixture (written at run time): one module holding `w` (a primitive) and `wo` (an object), with
 * probe leaves attempting each assignment through `self` and reading the member back.
 *
 * @module tests/vitests/suites/context/run-readonly-self-write
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "run-readonly-self-write");
const BASE = path.join(ROOT, "api");

const CONFIGS = getMatrixConfigs({ hook: { enabled: true } }).map(({ name, config }) => ({
	name,
	config: { ...config, api: { ...config.api, mutations: { ...config.api?.mutations, freeze: true } } }
}));

/**
 * The flows a write inside a run can take.
 * @type {Record<string, function(object, Function): Promise<*>>}
 */
const FLOWS = {
	run: (api, fn) => api.slothlet.context.run({}, fn),
	fullScope: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }),
	partialScope: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn })
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "writer.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"/** The module's own members of `self`, as module code keeps them: `w` a primitive, `wo` an object. */",
			"export function seed() {",
			"\tself.w = 1;",
			"\tself.wo = { a: 1 };",
			"\treturn true;",
			"}",
			"/** A strict-mode assignment to `self.w`, with the outcome and what `self.w` reads back. */",
			"export function attempt(value) {",
			"\ttry {",
			"\t\tself.w = value;",
			'\t\treturn { outcome: "ok", seen: self.w };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: self.w };",
			"\t}",
			"}",
			"/** The member's own value written back to it, with the outcome and what `self.w` reads back. */",
			"export function attemptOwn() {",
			"\ttry {",
			"\t\tconst own = self.w;",
			"\t\tself.w = own;",
			'\t\treturn { outcome: "ok", seen: self.w };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: self.w };",
			"\t}",
			"}",
			"/** The member's own node written back to `self.wo`, with the outcome and what `self.wo` reads back. */",
			"export function attemptOwnObject() {",
			"\ttry {",
			"\t\tconst own = self.wo;",
			"\t\tself.wo = own;",
			'\t\treturn { outcome: "ok", seen: self.wo };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.constructor?.name ?? String(error), seen: self.wo };",
			"\t}",
			"}",
			"/** What `self.w` reads. */",
			"export function readW() {",
			"\treturn self.w;",
			"}",
			"/** What `self.wo` reads. */",
			"export function readWO() {",
			"\treturn self.wo;",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("Context > a read-only member of self refuses a write inside a run as anywhere (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		// The module seeds its own members of `self`, then the host makes `w` read-only the way it does.
		await api.writer.seed();
		Object.defineProperty(api, "w", { writable: false });
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("outside any flow, the assignment throws a TypeError, as on a plain object", async () => {
		const made = await api.writer.attempt("x");
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it("outside any flow, the member's own value written back throws a TypeError too", async () => {
		const made = await api.writer.attemptOwn();
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it("in a partial scope, the assignment throws a TypeError", async () => {
		const made = await FLOWS.partialScope(api, () => api.writer.attempt("x"));
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it.each(["run", "fullScope"])("inside %s, the assignment throws a TypeError, as anywhere else", async (flowName) => {
		const made = await FLOWS[flowName](api, () => api.writer.attempt("x"));
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it.each(["run", "fullScope"])("inside %s, the member's own value written back throws a TypeError too", async (flowName) => {
		const made = await FLOWS[flowName](api, () => api.writer.attemptOwn());
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it("inside a run nested in a run, the assignment throws a TypeError", async () => {
		const made = await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => api.writer.attempt("x")));
		expect(made.outcome).toBe("TypeError");
		expect(made.seen).toBe(1);
	});

	it("the member the instance holds is unchanged after the refused writes, and still reads", async () => {
		expect(api.w).toBe(1);
		expect(Object.getOwnPropertyDescriptor(api, "w")?.writable).toBe(false);
		expect(await api.writer.readW()).toBe(1);
		const made = await api.slothlet.context.run({}, () => api.writer.readW());
		expect(made).toBe(1);
	});
});

describe.each(CONFIGS)("Context > a member of a frozen api refuses its own node written back in a run (#1493) — $name", ({ config }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.writer.seed();
		Object.freeze(api);
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("outside any flow, writing the member's own node back throws a TypeError, as on a frozen object", async () => {
		const made = await api.writer.attemptOwnObject();
		expect(made.outcome).toBe("TypeError");
	});

	it("outside any flow, writing any other value throws a TypeError too", async () => {
		const made = await api.writer.attempt("x");
		expect(made.outcome).toBe("TypeError");
	});

	it("inside a run, writing the member's own node back throws a TypeError, as on a frozen object", async () => {
		const made = await api.slothlet.context.run({}, () => api.writer.attemptOwnObject());
		expect(made.outcome).toBe("TypeError");
	});

	it("inside a run, writing any other value throws a TypeError too", async () => {
		const made = await api.slothlet.context.run({}, () => api.writer.attempt("x"));
		expect(made.outcome).toBe("TypeError");
	});

	it("inside a run nested in a run, writing the member's own node back throws a TypeError too", async () => {
		const made = await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => api.writer.attemptOwnObject()));
		expect(made.outcome).toBe("TypeError");
	});

	it("the member the instance holds is unchanged after the refused writes", async () => {
		expect(api.wo).toEqual({ a: 1 });
		expect(api.w).toBe(1);
	});
});
