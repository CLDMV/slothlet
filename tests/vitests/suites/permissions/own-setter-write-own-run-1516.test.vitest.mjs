/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-own-run-1516.test.vitest.mjs
 *	@Date: 2026-12-22T06:05:46-08:00 (1797948346)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T06:14:51-08:00 (1797948891)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write the host's own setter makes is the host's only from the body of the run the host started (#1516).
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object `obj` with a data member `store` and setters that reach
 * their own node in every way that is not the setter's own body: one that reads a getter of the same node that writes,
 * one that triggers another setter of the same node, one that writes itself again, and one that calls host code that
 * writes the node. Under a deny on every data write, the host writes each, on the plain api and in a `run.self` it
 * opened, eager and lazy, async and live, with precise and with fast attribution. The host's own write of a setter that
 * writes its node is accepted, as its other writes are, and the setter's own body changes the node. Every other way in
 * is refused as next refuses it: the getter's write, the triggered setter's write, the recursive write and the host
 * code's write are the module's, and the store is as it was. The answers are the same on the plain api and in the run.
 * @module tests/vitests/suites/permissions/own-setter-write-own-run-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-own-run-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");

const OK = "ok";

const DATA_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tset own(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset viaGet(_value) {",
	"\t\tvoid this.g;",
	"\t},",
	"\tget g() {",
	"\t\tthis.store = 99;",
	"\t},",
	"\tset a(value) {",
	"\t\tthis.b = value;",
	"\t},",
	"\tset b(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset rec(value) {",
	"\t\tif (value > 0) this.rec = value - 1;",
	"\t\telse this.store = 77;",
	"\t},",
	"\tset viaHost(value) {",
	"\t\tglobalThis.__rvHostFn(value);",
	"\t}",
	"};",
	""
].join("\n");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const DENY_ALL = [{ caller: "**", target: "data.**:write", effect: "deny" }];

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
])("a write a setter makes comes from the body of the run the host started (#1516) — %s / %s / %s", (runtime, mode, attribution) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis.__rvHostFn;
	});

	/**
	 * Make an instance under the deny, with the data module mounted and loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_ALL, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		await api.data.obj;
		return api;
	}

	/** The places the host makes a write from: the plain api, and a run.self it opened. */
	const PLACES = [
		["on the plain api", (write) => write(api)],
		["in a run.self the host opened", (write) => api.slothlet.context.run.self({}, (view) => write(view))]
	];

	describe.each(PLACES)("%s", (_where, from) => {
		it("accepts the host's own write of a setter that writes its node, and the setter's own write with it", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.own = 5)), held: view.data.obj.store }));
			expect(seen).toEqual({ code: OK, held: 5 });
		});

		it("refuses a write a getter of the same node the setter reads makes", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.viaGet = 1)), held: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("refuses a write a setter of the same node the setter triggers makes", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.a = 5)), held: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("refuses the write the setter makes writing itself again", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.rec = 1)), held: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("refuses a write host code the setter calls makes", async () => {
			await make();
			globalThis.__rvHostFn = (value) => {
				api.data.obj.store = value;
			};
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.viaHost = 9)), held: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});
	});
});
