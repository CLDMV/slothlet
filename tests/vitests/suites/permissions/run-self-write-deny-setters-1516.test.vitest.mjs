/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-self-write-deny-setters-1516.test.vitest.mjs
 *	@Date: 2026-12-17T23:23:20-08:00 (1797578600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:26:32-08:00 (1797582392)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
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
const DENY = { caller: "**", target: "data.**:write", effect: "deny" };

const DATA_MJS = [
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
	"\t}",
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
])("run.self write-deny setters (#1516) — $runtime / $mode", (runtime, mode) => {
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

	it("the host's api refuses a setter on a class instance's prototype", async () => {
		await make();
		let code = "ok";
		try {
			api.data.inst.q = 7;
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(DENIED);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});

	it("the host's api refuses a setter through an object inheriting from a node", async () => {
		await make();
		let code = "ok";
		try {
			Object.create(api.data.obj).sx = 8;
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(DENIED);
		expect(storesAfter()).toEqual({ objStore: 1, instStore: 1 });
	});
});
