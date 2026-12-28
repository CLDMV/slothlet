/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-accessor-write.test.vitest.mjs
 *	@Date: 2026-12-28T03:01:31-08:00 (1798455691)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T03:27:25-08:00 (1798457245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's assignment over an accessor of an object stored at runtime keeps the value it was
 * given when no setter runs for it (#1601).
 *
 * @module tests/vitests/suites/context/run-stored-accessor-write
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-stored-accessor-write");
const BASE = path.join(ROOT, "api");

const FLOWS = {
	run: (api, fn) => api.slothlet.context.run({}, fn),
	fullScope: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }),
	runInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, fn)),
	fullInRun: (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn }))
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

/** The leaf each writing module carries: assign at a path, then read it back. */
const WRITE = [
	"export function write(parts, value) {",
	"\tconst key = parts[parts.length - 1];",
	"\tlet at = self;",
	"\tfor (const part of parts.slice(0, -1)) at = at[part];",
	'\tlet outcome = "ok";',
	"\ttry {",
	"\t\tat[key] = value;",
	"\t} catch (error) {",
	"\t\toutcome = error?.code ?? error?.constructor?.name;",
	"\t}",
	"\treturn { outcome, seen: at[key] };",
	"}"
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	const file = (name, lines) => writeFileSync(path.join(BASE, name), `${lines.join("\n")}\n`);
	file("shop.mjs", [
		"let t = 7;",
		"export default {",
		"\tget total() {",
		"\t\treturn t;",
		"\t},",
		"\tset total(value) {",
		"\t\tt = value;",
		"\t}",
		"};"
	]);
	file("obj.mjs", ["export default {", "\ta: 1,", "\tping() {", "\t\treturn 1;", "\t}", "};"]);
	file("inst.mjs", [
		"class Box {",
		"\tconstructor() {",
		"\t\tthis.store = 1;",
		'\t\tObject.defineProperty(this, "v", {',
		"\t\t\tget() {",
		"\t\t\t\treturn this.store;",
		"\t\t\t},",
		"\t\t\tset(value) {",
		"\t\t\t\tthis.store = value;",
		"\t\t\t},",
		"\t\t\tenumerable: true,",
		"\t\t\tconfigurable: true",
		"\t\t});",
		"\t}",
		"}",
		"export default new Box();"
	]);
	file("other.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function storeCopied() {",
		'\tconst { set } = Object.getOwnPropertyDescriptor(self.shop, "total");',
		'\tself.obj.m = Object.defineProperty({}, "cp", { get: () => "F", set, enumerable: true, configurable: true });',
		"}",
		"export function storeOwn() {",
		"\tself.obj.m = {",
		"\t\tstore: 1,",
		"\t\tget cp() {",
		"\t\t\treturn this.store;",
		"\t\t},",
		"\t\tset cp(value) {",
		"\t\t\tthis.store = value;",
		"\t\t}",
		"\t};",
		"}",
		"export function storeGetter() {",
		'\tself.obj.m = Object.defineProperty({}, "cp", { get: () => "F", enumerable: true, configurable: true });',
		"}",
		...WRITE
	]);
	file("user.mjs", ['import { self } from "@cldmv/slothlet/runtime";', ...WRITE]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)(
	"Context > a run's write over an accessor of an object stored at runtime (#1601) — $mode, $runtime, permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		beforeEach(async () => {
			const rules = [
				{ caller: "*.**", target: "**:write", effect: "allow" },
				{ caller: "user.**", target: "shop.total", effect: "deny" }
			];
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: permissions === "off" ? { mode: "off" } : { mode: "on", policy: "allow", rules }
			});
			await api.obj.ping();
			api.shop.total = 7;
			await api.other.storeCopied();
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		describe.each(Object.keys(FLOWS))("in the %s flow", (flowName) => {
			const flow = FLOWS[flowName];
			// In a run nested in a run the outer run's view describes the accessor, and the write runs its setter.
			const nested = flowName.endsWith("InRun");
			// The writer the rules deny `shop.total` is left out where the write would reach it.
			const writers = nested && permissions === "on" ? ["other"] : ["other", "user"];

			it.each(writers)("the write %s makes through a copied setter answers for the flow it is made in", async (writer) => {
				const made = await flow(api, async () => ({ ...(await api[writer].write(["obj", "m", "cp"], 9)), total: api.shop.total }));
				expect(made).toEqual(nested ? { outcome: "ok", seen: "F", total: 9 } : { outcome: "ok", seen: 9, total: 7 });
				expect(api.shop.total).toBe(nested ? 9 : 7);
				expect(api.obj.m.cp).toBe("F");
			});

			it.each(writers)("the write %s makes through a setter that writes through `this` stays in the run", async (writer) => {
				await api.other.storeOwn();
				const made = await flow(api, async () => ({ ...(await api[writer].write(["obj", "m", "cp"], 9)), total: api.shop.total }));
				expect(made).toEqual({ outcome: "ok", seen: 9, total: 7 });
				expect(api.obj.m.cp).toBe(1);
			});

			it.each(writers)("the write %s makes over a getter alone is refused", async (writer) => {
				await api.other.storeGetter();
				const made = await flow(api, async () => ({ ...(await api[writer].write(["obj", "m", "cp"], 9)), total: api.shop.total }));
				expect(made).toEqual({ outcome: "TypeError", seen: "F", total: 7 });
				expect(api.obj.m.cp).toBe("F");
			});

			it.each(writers)("after the host wrote through a copied setter, the write %s makes answers the same way", async (writer) => {
				api.obj.m.cp = 5;
				expect(api.shop.total).toBe(5);
				const made = await flow(api, async () => ({ ...(await api[writer].write(["obj", "m", "cp"], 9)), total: api.shop.total }));
				expect(made).toEqual(nested ? { outcome: "ok", seen: "F", total: 9 } : { outcome: "ok", seen: 9, total: 5 });
				expect(api.shop.total).toBe(nested ? 9 : 5);
			});

			it("the write the host makes through a copied setter runs the setter", async () => {
				const made = await flow(api, async () => {
					api.obj.m.cp = 9;
					return { seen: api.obj.m.cp, total: api.shop.total };
				});
				expect(made).toEqual({ seen: "F", total: 9 });
				expect(api.shop.total).toBe(9);
				expect(api.obj.m.cp).toBe("F");
			});

			it.each(["other", "user"])("the write %s makes over an accessor a class instance holds itself stays in the run", async (writer) => {
				const made = await flow(api, async () => await api[writer].write(["inst", "v"], 9));
				expect(made).toEqual({ outcome: "ok", seen: 9 });
				expect(api.inst.v).toBe(1);
			});
		});
	}
);
