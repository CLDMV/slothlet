/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-proxy-print-code-2061.test.vitest.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T00:00:00-08:00 (1798185600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's print of a module's own Proxy, with and without code in it that a print runs (#2061).
 *
 * With nothing in it a print would run, the node prints as the plain Proxy does and none of its traps run. With a
 * display hook or other code a print runs anywhere in it, that code is the module's: it runs as the module
 * (docs/PERMISSIONS.md, "Code a module hands out runs as its definer"), so a member the module is denied stays refused.
 * @module tests/vitests/suites/unified-wrapper/inspect-proxy-print-code-2061
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("inspect-proxy-print-code");
let rows = 0;

/** What every module starts with: `run` reads the denied member and records what it got. */
const HEAD = `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";
const C = util.inspect.custom;
const run = () => {
	let got;
	try { got = self.denied.name; } catch (error) { got = error?.code ?? "threw"; }
	(globalThis.__reads2061 ??= []).push(got);
	return "RAN";
};
const traps = new Proxy({}, { get(_, trap) { (globalThis.__traps2061 ??= []).push(trap); return undefined; } });
`;

/** Targets a print runs no code of. */
const QUIET = {
	members: "{ a: 1, o: { b: [1, { c: 2 }] }, s: 'x', n: null }",
	functions: "{ f() {}, g: () => 1, async h() {}, *i() {} }",
	accessor: "{ get g() { return run(); } }",
	symbol: "{ [Symbol.for('k')]: 1 }",
	array: "[1, 2, { a: 1 }]",
	map: "new Map([[1, { a: 1 }], ['k', [2]]])",
	set: "new Set([{ a: 1 }, 2])",
	date: "{ d: new Date(0) }",
	bare: "{ o: Object.assign(Object.create(null), { a: 1 }) }",
	circle: "(() => { const o = { a: 1 }; o.self = o; return o; })()"
};

/** Targets with code in them a print of the plain Proxy runs. */
const CODE = {
	hook: "{ a: 1, [C]: run }",
	nestedHook: "{ a: 1, n: { [C]: run } }",
	deepHook: "{ a: { b: { c: { [C]: run } } } }",
	hookInArray: "[{ [C]: run }]",
	hookInMap: "new Map([[1, { [C]: run }]])",
	hookInSet: "new Set([{ [C]: run }])",
	hookOnFunction: "{ f: Object.assign(function f() {}, { [C]: run }) }",
	inheritedHook: "{ o: Object.create({ [C]: run }) }",
	classHook: "new (class K { a = 1; [C]() { return run(); } })()",
	ownProxy: "{ p: new Proxy({ [C]: run }, {}) }",
	tag: "{ a: 1, o: { b: 1, get [Symbol.toStringTag]() { return run(); } } }",
	constructorName: "{ o: { b: 1, constructor: Object.defineProperty(function () {}, 'name', { get: run }) } }",
	functionName: "{ f: Object.defineProperty(function () {}, 'name', { get: run }) }",
	mapWalk: "{ m: Object.defineProperty(new Map([[1, 2]]), 'size', { get() { run(); return 1; } }) }",
	arrayAccessor: "Object.defineProperty([1, 2, 3, 4, 5, 6, 7, 8], 7, { enumerable: true, get: run })"
};

const BESIDE = "export const log = { [C]: run };\n";

/**
 * Write a row's own fixture.
 * @param {string} target - The source of the Proxy's object.
 * @param {string} [more] - Source after the default export.
 * @returns {string} The base folder.
 */
function makeBase(target, more = "") {
	const base = join(ROOT, `row-${rows++}`);
	mkdirSync(base, { recursive: true });
	writeFileSync(join(base, "px.mjs"), `${HEAD}export default new Proxy(${target}, traps);\n${more}`);
	writeFileSync(join(base, "denied.mjs"), 'export default { name: "SECRET" };\n');
	return base;
}

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const CELLS = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) =>
		[
			{ capture: true, provenance: true },
			{ capture: false, provenance: true },
			{ capture: true, provenance: false },
			{ capture: false, provenance: false }
		].map((caller) => ({ runtime, mode, ...caller }))
	)
);

describe.each(CELLS)(
	"the host's print of a module's own Proxy $runtime/$mode capture=$capture provenance=$provenance",
	({ runtime, mode, capture, provenance }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis.__reads2061;
			delete globalThis.__traps2061;
		});

		/**
		 * Build an instance over a fixture, its node loaded and both records cleared.
		 * @param {string} base - The fixture.
		 * @returns {Promise<void>} Once loaded.
		 */
		async function make(base) {
			api = await slothlet({
				base,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [{ caller: "px.**", target: "denied.**", effect: "deny" }],
					caller: { attribution: "precise", capture, provenance }
				}
			});
			await api.px;
			delete globalThis.__reads2061;
			delete globalThis.__traps2061;
		}

		it.each(Object.keys(QUIET))("%s: the plain Proxy's print, no trap run, outside and inside a run", async (name) => {
			await make(makeBase(QUIET[name]));
			const plain = util.inspect(new Proxy(new Function(`const run = () => {}; return (${QUIET[name]});`)(), {}));
			expect(util.inspect(api.px)).toBe(plain);
			expect(await api.slothlet.context.run({}, () => util.inspect(api.px))).toBe(plain);
			expect(globalThis.__traps2061).toBeUndefined();
			expect(globalThis.__reads2061).toBeUndefined();
		});

		it.each([...Object.keys(CODE), "beside"])("%s: code the print runs reads nothing its module is denied", async (name) => {
			await make(name === "beside" ? makeBase("{ a: 1 }", BESIDE) : makeBase(CODE[name]));
			const texts = [util.inspect(api.px), await api.slothlet.context.run({}, () => util.inspect(api.px))];
			expect(texts.join()).not.toContain("SECRET");
			for (const got of globalThis.__reads2061 ?? []) expect(got).not.toBe("SECRET");
		});
	}
);
