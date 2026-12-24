/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/host-run-self-setter-write-1516.test.vitest.mjs
 *	@Date: 2026-12-21T14:08:11-08:00 (1797890891)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:00:00-08:00 (1797840000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's write to a node's setter that writes its own node is accepted under any write rule (#1516).
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object with a setter that writes the object's own member and
 * a class instance whose prototype holds such a setter, plus a setter that writes another module's node and a function
 * that writes. The host writes the own setter and the class-prototype setter on the plain api, in a `run.self` it
 * opened, in one it opened and awaited in, and in a nested one, under a deny on every data write, a deny for the data
 * module's own callers and a deny on the node's parent, in eager/lazy × async/live × precise/fast. The writes are
 * accepted and the node holds the value. A `run.self` a module opens (also inside one the host opened), a module's
 * setter that writes another module's node, a module function that writes and a module's own write of the setter stay
 * refused.
 * @module tests/vitests/suites/permissions/host-run-self-setter-write-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "host-run-self-setter-write-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const WRITER = path.join(ROOT, "writer");

const OK = "ok";
const REFUSED = new Set(["PERMISSION_DENIED", "LOOSE_SET_NOT_OWNED"]);

const DATA_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tset v(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset cross(value) {",
	"\t\tself.writer.bag.x = value;",
	"\t}",
	"};",
	"",
	"class Holder {",
	"\tstore = 1;",
	"\tset q(value) {",
	"\t\tthis.store = value;",
	"\t}",
	"}",
	"",
	"export const inst = new Holder();",
	"",
	"export function writes() {",
	"\tself.data.obj.store = 9;",
	"}",
	""
].join("\n");

const WRITER_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export const bag = { x: 0 };",
	"",
	"function write(view, shape) {",
	'\tif (shape === "own") view.data.obj.v = 5;',
	"\telse view.data.inst.q = 7;",
	"}",
	"",
	"function codeOf(error) {",
	"\treturn error?.code ?? error?.message;",
	"}",
	"",
	"export function act(shape) {",
	'\tlet code = "ok";',
	"\ttry {",
	"\t\twrite(self, shape);",
	"\t} catch (error) {",
	"\t\tcode = codeOf(error);",
	"\t}",
	"\treturn code;",
	"}",
	"",
	"export async function openSelf(shape) {",
	"\treturn self.slothlet.context.run.self({}, (view) => {",
	'\t\tlet code = "ok";',
	"\t\ttry {",
	"\t\t\twrite(view, shape);",
	"\t\t} catch (error) {",
	"\t\t\tcode = codeOf(error);",
	"\t\t}",
	"\t\treturn code;",
	"\t});",
	"}",
	""
].join("\n");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(DATA, { recursive: true });
	mkdirSync(WRITER, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(WRITER, "writer.mjs"), WRITER_MJS);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULE_SETS = [
	["a deny on every data write", { caller: "**", target: "data.**:write", effect: "deny" }],
	["a deny on every data write for the data module's callers", { caller: "data.**", target: "data.**:write", effect: "deny" }],
	["a deny on the parent's write", { caller: "**", target: "data.*:write", effect: "deny" }]
];

const SHAPES = [
	["own", (view) => (view.data.obj.v = 5), (view) => view.data.obj.store, 5],
	["proto", (view) => (view.data.inst.q = 7), (view) => view.data.inst.store, 7]
];

/**
 * Run a write and answer the code it ended with.
 * @param {function(): void} write - The write.
 * @returns {string} "ok" or the error's code.
 */
function codeOf(write) {
	try {
		write();
		return OK;
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("the host's setter write in its run.self (#1516) — %s / %s / %s", (runtime, mode, attribution) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Make an instance under a rule, with the data and writer modules mounted and loaded.
	 * @param {object} rule - The rule.
	 * @returns {Promise<object>} The api.
	 */
	async function make(rule) {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [rule], caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("writer", WRITER);
		await api.data.obj;
		await api.data.inst;
		await api.data.writes;
		await api.writer.act;
		await api.writer.openSelf;
		return api;
	}

	describe.each(RULE_SETS)("%s", (_title, rule) => {
		describe.each(SHAPES)("%s setter", (shape, write, read, value) => {
			it("is accepted on the plain api", async () => {
				await make(rule);
				expect(codeOf(() => write(api))).toBe(OK);
				expect(read(api)).toBe(value);
			});

			it("is accepted in a run.self the host opened", async () => {
				await make(rule);
				const seen = await api.slothlet.context.run.self({}, (view) => ({ code: codeOf(() => write(view)), held: read(view) }));
				expect(seen).toEqual({ code: OK, held: value });
			});

			it("is accepted after an await in a run.self the host opened", async () => {
				await make(rule);
				const seen = await api.slothlet.context.run.self({}, async (view) => {
					await Promise.resolve();
					return { code: codeOf(() => write(view)), held: read(view) };
				});
				expect(seen).toEqual({ code: OK, held: value });
			});

			it("is accepted in a run.self opened inside one the host opened", async () => {
				await make(rule);
				const seen = await api.slothlet.context.run.self({}, () =>
					api.slothlet.context.run.self({}, (inner) => ({ code: codeOf(() => write(inner)), held: read(inner) }))
				);
				expect(seen).toEqual({ code: OK, held: value });
			});

			it("stays refused when module code writes it", async () => {
				await make(rule);
				const code = await api.writer.act(shape);
				expect(REFUSED.has(code)).toBe(true);
				expect(read(api)).toBe(1);
			});

			it("stays refused in a run.self a module opens", async () => {
				await make(rule);
				const code = await api.writer.openSelf(shape);
				expect(REFUSED.has(code)).toBe(true);
				expect(read(api)).toBe(1);
			});

			it("stays refused in a run.self a module opens inside one the host opened", async () => {
				await make(rule);
				const code = await api.slothlet.context.run.self({}, () => api.writer.openSelf(shape));
				expect(REFUSED.has(code)).toBe(true);
				expect(read(api)).toBe(1);
			});
		});

		it("stays refused for a setter that writes another module's node", async () => {
			await make(rule);
			const seen = await api.slothlet.context.run.self({}, (view) => codeOf(() => (view.data.obj.cross = 3)));
			expect(REFUSED.has(seen)).toBe(true);
			expect(api.writer.bag.x).toBe(0);
		});

		it("stays refused for a module function that writes, called in the host's run.self", async () => {
			await make(rule);
			const seen = await api.slothlet.context.run.self({}, (view) => codeOf(() => view.data.writes()));
			expect(REFUSED.has(seen)).toBe(true);
			expect(api.data.obj.store).toBe(1);
		});
	});
});
