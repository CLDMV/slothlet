/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-self-write-deny-setters-1516.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:28:45-08:00 (1797852525)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write inside a run meets the same rules a write outside one does (#1516): a setter the node holds
 * runs wherever the write is made, and the writes the setter itself makes are decided as writes on the node — an own
 * setter, a class-prototype one and one written through an object that inherits from the node alike, single runs and
 * nested ones, as module code's writes are. A setter the outer run defines is the outer run's own to write in an
 * inner one.
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object with data and accessor members, a class instance and
 * a function; `writer.writer.mjs` writes another module's subtree. Rows write through a run.self view, single and
 * nested, and on the plain api, as the host and as another module, under a deny on every data write. A write to a
 * setter the node holds is refused with `PERMISSION_DENIED` when the setter writes a member of `this`, and a refused
 * write changes nothing. A setter the outer run defines, written in an inner run — directly and through an object
 * that inherits from the node — answers as the outer run's own, under four rule sets: the deny, the same with the
 * node's own callers allowed, permissions off, and permissions disabled.
 * @module tests/vitests/suites/permissions/run-self-write-deny-setters-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-self-write-deny-setters-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const WRITER = path.join(ROOT, "writer");

const DENIED = "PERMISSION_DENIED";
const OK = "ok";
const DENY = { caller: "**", target: "data.**:write", effect: "deny" };

const DATA_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"let CL = 0;",
	"",
	"export function peek() {",
	"\treturn CL;",
	"}",
	"",
	'export const SYM = Symbol.for("slothlet.probe.1516.run");',
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tget sx() {",
	"\t\treturn this.store;",
	"\t},",
	"\tset sx(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset v(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset rep(value) {",
	"\t\tCL = 100;",
	"\t},",
	"\tset del(value) {",
	"\t\tCL = 200;",
	"\t},",
	"\tda: 1",
	"};",
	"",
	"class Holder {",
	"\tstore = 1;",
	"\tget q() {",
	"\t\treturn this.store;",
	"\t}",
	"\tset q(value) {",
	"\t\tthis.store = value;",
	"\t}",
	"}",
	"",
	"export const inst = new Holder();",
	"",
	"export function fn() {",
	'\treturn "fn";',
	"}",
	"",
	"export function turnDa() {",
	'\tObject.defineProperty(obj, "da", {',
	"\t\tset(value) {",
	"\t\t\tobj.store = value;",
	"\t\t},",
	"\t\tenumerable: true,",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function replaceRep() {",
	'\tObject.defineProperty(obj, "rep", {',
	"\t\tset(value) {",
	"\t\t\tCL = 300;",
	"\t\t},",
	"\t\tenumerable: true,",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function deleteDel() {",
	"\tdelete obj.del;",
	"}",
	"",
	"export function addReadOnly() {",
	'\tObject.defineProperty(obj, "ro", {',
	"\t\tvalue: 9,",
	"\t\twritable: false,",
	"\t\tenumerable: true,",
	"\t\tconfigurable: false",
	"\t});",
	"}",
	"",
	"export function addLateData() {",
	'\tObject.defineProperty(obj, "ld", {',
	"\t\tvalue: 7,",
	"\t\twritable: true,",
	"\t\tenumerable: true,",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function installSym() {",
	"\tObject.defineProperty(obj, SYM, {",
	"\t\tset(value) {",
	"\t\t\tobj.store = value;",
	"\t\t},",
	"\t\tenumerable: true,",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function installInst() {",
	'\tObject.defineProperty(inst, "v", {',
	"\t\tset(value) {",
	"\t\t\tthis.mark = value;",
	"\t\t},",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function installFn() {",
	'\tObject.defineProperty(fn, "v", {',
	"\t\tset(value) {",
	"\t\t\tfn.tag = value;",
	"\t\t},",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function ownerAct(shape) {",
	'\tlet code = "ok";',
	"\ttry {",
	'\t\tconst node = shape === "fnv" ? self.data.fn : self.data.obj;',
	'\t\tif (shape === "symown") node[Symbol.for("slothlet.probe.1516.run")] = 5;',
	'\t\telse if (shape === "fnv") node.v = 5;',
	'\t\telse if (shape === "daown") node.da = 5;',
	'\t\telse if (shape === "repown") node.rep = 5;',
	'\t\telse if (shape === "delown") node.del = 5;',
	'\t\telse if (shape === "ldown") node.ld = 5;',
	'\t\telse if (shape === "instv") self.data.inst.v = 5;',
	"\t} catch (error) {",
	"\t\tcode = error?.code ?? error?.message;",
	"\t}",
	"\treturn code;",
	"};",
	""
].join("\n");

const WRITER_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"const SHAPES = {",
	"\town: () => {",
	"\t\tself.data.obj.v = 5;",
	"\t},",
	"\tproto: () => {",
	"\t\tself.data.inst.q = 7;",
	"\t},",
	"\their: () => {",
	"\t\tObject.create(self.data.obj).sx = 8;",
	"\t},",
	"\tsymown: () => {",
	'\t\tself.data.obj[Symbol.for("slothlet.probe.1516.run")] = 5;',
	"\t}",
	"};",
	"",
	"export function act(shape) {",
	'\tlet code = "ok";',
	"\ttry {",
	"\t\tSHAPES[shape]();",
	"\t} catch (error) {",
	"\t\tcode = error?.code ?? error?.message;",
	"\t}",
	'\tlet objStore = "unreadable";',
	'\tlet instStore = "unreadable";',
	"\ttry {",
	"\t\tobjStore = self.data.obj.store;",
	"\t} catch {",
	'\t\tobjStore = "unreadable";',
	"\t}",
	"\ttry {",
	"\t\tinstStore = self.data.inst.store;",
	"\t} catch {",
	'\t\tinstStore = "unreadable";',
	"\t}",
	"\treturn JSON.stringify({ code, objStore, instStore });",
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

describe.each([
	["async", "eager"],
	["async", "lazy"],
	["live", "eager"],
	["live", "lazy"]
])("run.self write-deny setters (#1516) — %s / %s", (runtime, mode) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Make an instance with the deny rule on, with the data and writer modules mounted and loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", policy: "allow", rules: [DENY] } });
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("writer", WRITER);
		await api.data.obj;
		await api.data.inst;
		await api.writer.act;
		return api;
	}

	/**
	 * Write every shape through a run.self view and read back what the nodes hold, inside the run.
	 * @param {object} view - The run.self view.
	 * @returns {{own: string, proto: string, heir: string, objStore: number|string, instStore: number|string}} Codes and stores.
	 */
	function shapesInView(view) {
		const codes = {};
		for (const [shape, write] of Object.entries({
			own: (v) => {
				v.data.obj.v = 5;
			},
			proto: (v) => {
				v.data.inst.q = 7;
			},
			heir: (v) => {
				Object.create(v.data.obj).sx = 8;
			}
		})) {
			let code = "ok";
			try {
				write(view);
			} catch (error) {
				code = error?.code ?? error?.message;
			}
			codes[shape] = code;
		}
		return { ...codes, objStore: view.data.obj.store, instStore: view.data.inst.store };
	}

	/**
	 * What the real api holds once the run is over.
	 * @returns {{objStore: number|string, instStore: number|string}} The stores.
	 */
	function storesAfter() {
		return { objStore: api.data.obj.store, instStore: api.data.inst.store };
	}

	it("the host's run.self refuses the own setter on a node", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, (view) => shapesInView(view));
		expect(seen.own).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's run.self refuses a setter on a class instance's prototype", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, (view) => shapesInView(view));
		expect(seen.proto).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's run.self refuses a setter through an object inheriting from a node", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, (view) => shapesInView(view));
		expect(seen.heir).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's nested run.self refuses the own setter on a node", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => shapesInView(inner)));
		expect(seen.own).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's nested run.self refuses a setter on a class instance's prototype", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => shapesInView(inner)));
		expect(seen.proto).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's nested run.self refuses a setter through an object inheriting from a node", async () => {
		await make();
		const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => shapesInView(inner)));
		expect(seen.heir).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it.each(["own", "proto", "heir"])("module code refuses the %s setter under the same rule", async (shape) => {
		await make();
		const seen = JSON.parse(await api.writer.act(shape));
		expect(seen.code).toBe(DENIED);
		expect(seen.objStore).toBe(1);
		expect(seen.instStore).toBe(1);
	});

	it("the host's api refuses the own setter on a node", async () => {
		await make();
		let code = "ok";
		try {
			api.data.obj.v = 5;
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(DENIED);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	/**
	 * The rule sets each run row answers under: a deny on every data write; the same deny with the node's own
	 * callers allowed; permissions off (the built-in rules alone); and permissions disabled outright. Under the
	 * deny the write is refused; under the rest the setter runs and the module's state takes the value.
	 * @type {Array<{name: string, permissions: object, denied: boolean}>}
	 */
	const RUN_CONFIGS = [
		{ name: "a deny on every data write", permissions: { mode: "on", policy: "allow", rules: [DENY] }, denied: true },
		{
			name: "a deny on every data write, the node's own callers allowed",
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [DENY, { caller: "data.**", target: "data.**:write", effect: "allow" }]
			},
			denied: false
		},
		{ name: "permissions off", permissions: { mode: "off" }, denied: false },
		{ name: "permissions disabled", permissions: { mode: "disabled" }, denied: false }
	];

	/**
	 * Write a shape on a view, answering the code the write answers.
	 * @param {function(object): void} write - The write.
	 * @param {object} view - The view to write through.
	 * @returns {string} The code.
	 */
	const tryWrite = (write, view) => {
		try {
			write(view);
			return OK;
		} catch (error) {
			return error?.code ?? error?.message;
		}
	};

	/** The code the write a row made answered, and what its run's view held afterwards. @type {{code: string, seen: *}} */
	const answer = { code: OK, seen: null };

	/**
	 * Make an instance under the row's permissions, with the data and writer modules mounted and loaded.
	 * @param {object} permissions - The row's permissions.
	 * @returns {Promise<object>} The api.
	 */
	async function makeGrid(permissions) {
		const made = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
		await made.slothlet.api.add("data", DATA);
		await made.slothlet.api.add("writer", WRITER);
		await made.data.obj;
		await made.data.inst;
		await made.data.fn;
		await made.data.peek;
		await made.data.ownerAct;
		await made.data.SYM;
		await made.writer.act;
		await made.writer.actRun;
		await made.writer.actNested;
		return made;
	}

	describe.each(RUN_CONFIGS)("a setter the outer run defines, written in an inner run — $name", ({ permissions }) => {
		/**
		 * Define the setter in an outer run and write it in an inner one.
		 * @param {"heir"|"direct"} shape - The write.
		 * @returns {Promise<{code: string, hits: number}>} The code and how often the setter ran.
		 */
		async function outerDefines(shape) {
			api = await makeGrid(permissions);
			const hits = { n: 0 };
			await api.slothlet.context.run.self({}, (view) => {
				Object.defineProperty(view.data.obj, "n", {
					set() {
						hits.n += 1;
					},
					configurable: true
				});
				return api.slothlet.context.run.self({}, (w) => {
					answer.code = tryWrite(
						shape === "heir"
							? (v) => {
									Object.create(v.data.obj).n = 5;
								}
							: (v) => {
									v.data.obj.n = 6;
								},
						w
					);
				});
			});
			return { code: answer.code, hits: hits.n };
		}

		it("the heir write answers as the outer run's own", async () => {
			const seen = await outerDefines("heir");
			expect(seen.code).toBe(OK);
			expect(seen.hits).toBe(1);
		});

		it("the direct write answers as the outer run's own", async () => {
			const seen = await outerDefines("direct");
			expect(seen.code).toBe(OK);
			expect(seen.hits).toBe(1);
		});
	});
});
