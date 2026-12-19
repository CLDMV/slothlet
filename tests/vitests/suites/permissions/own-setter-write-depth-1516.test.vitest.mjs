/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-depth-1516.test.vitest.mjs
 *	@Date: 2026-12-18T16:36:39-08:00 (1797640599)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:56:19-08:00 (1797652579)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host write to a node's own setter is answered the same at every depth (#1516), and a setter the
 * module adds to its object after the node was built is held to the node's rules for the host and the owning module
 * alike (#1516).
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object with a data member `store` and a setter `w` that writes
 * only the module's own state (`CL`), so the write it makes never re-enters the node's traps: nothing else decides it.
 * The host writes it on the node itself (`own`) and through an object that inherits from it (`heir`), outside any run,
 * inside a `run.self`, and inside a `run.self` opened in a `run.self` — the same setter, the same rule. Module code
 * answers `PERMISSION_DENIED` for the own setter under a `data.**:write` deny at every depth, and the host answers as
 * module code does: plain api, a single run and a nested run give one answer. A rule that allows the node's own caller,
 * and no rule at all, leave the write as it is. A refused write changes nothing: not the module's state, not the
 * instance. The reviewer's probe (round 2 of #1516) recorded the eager and lazy answers for every row; they agree, so
 * the suite runs the eager async instance. A second fixture, `data.late.mjs`, exports an object that holds no setter
 * when the node is built and an `install` that adds one afterwards, so the write of it reaches the module's own
 * object rather than a member the node adopted; the host's write of it and the owning module's write of it answer
 * the rule the same way, under the same four configs.
 * @module tests/vitests/suites/permissions/own-setter-write-depth-1516
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-depth-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");

const DENIED = "PERMISSION_DENIED";
const OK = "ok";

const DATA_MJS = [
	"let CL = 0;",
	"",
	"export function peek() {",
	"\treturn CL;",
	"}",
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tset w(value) {",
	"\t\tCL = value;",
	"\t}",
	"};",
	""
].join("\n");

/**
 * A module whose object holds no setter when the node is built: `install` adds one afterwards, so a write of it
 * reaches the module's own object rather than a member the node adopted, and `writeSelf` makes the write the owning
 * module itself.
 */
const LATE_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export const obj = {",
	"\tstore: 1",
	"};",
	"",
	"export function install() {",
	'\tObject.defineProperty(obj, "v", {',
	"\t\tset(value) {",
	"\t\t\tobj.store = value;",
	"\t\t},",
	"\t\tconfigurable: true",
	"\t});",
	"}",
	"",
	"export function writeSelf() {",
	"\tself.data.late.obj.v = 5;",
	"}",
	""
].join("\n");

/**
 * The rules each row runs under: no rule at all, a deny on every data write, a deny on the writes the node's own
 * callers make, and a deny on every data write with the node's own callers allowed.
 * @type {Array<{name: string, rules: Array<object>, denied: boolean}>}
 */
const CONFIGS = [
	{ name: "no rules", rules: [], denied: false },
	{
		name: "a deny on every data write",
		rules: [{ caller: "**", target: "data.**:write", effect: "deny" }],
		denied: true
	},
	{
		name: "a deny on the node's own writes",
		rules: [{ caller: "data.**", target: "data.**:write", effect: "deny" }],
		denied: true
	},
	{
		name: "a deny on every data write, the node's own callers allowed",
		rules: [
			{ caller: "**", target: "data.**:write", effect: "deny" },
			{ caller: "data.**", target: "data.**:write", effect: "allow" }
		],
		denied: false
	}
];

/**
 * The write each shape makes: on the node, and on an object that inherits from it. Both run the node's own setter,
 * which writes only the module's own state.
 * @type {Record<string, function(object): void>}
 */
const SHAPES = {
	own: (view) => {
		view.data.obj.w = 3;
	},
	heir: (view) => {
		Object.create(view.data.obj).w = 4;
	}
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(DATA, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(DATA, "late.mjs"), LATE_MJS);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("a host write to a node's own setter under $name", ({ rules, denied }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Make an instance under the row's rules, with the data module mounted and its node loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({
			base: BASE,
			mode: "eager",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.slothlet.api.add("data", DATA);
		await api.data.obj;
		await api.data.peek;
		return api;
	}

	/**
	 * Write the shape outside any run, and read what the module's state holds.
	 * @returns {{code: string, peek: number}} The write's answer and the module's state.
	 */
	function writePlain() {
		let code = OK;
		try {
			SHAPES.own(api);
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		return { code, peek: api.data.peek() };
	}

	/**
	 * Write the shape through a run.self view the callback is handed, and read what the module's state holds once the
	 * run is over.
	 * @param {boolean} nested - Whether the run.self opens inside another one.
	 * @returns {Promise<{code: string, peek: number}>} The write's answer and the module's state.
	 */
	async function writeInRun(nested) {
		let code = OK;
		let peek;
		const write = (view) => {
			try {
				SHAPES.own(view);
			} catch (error) {
				code = error?.code ?? error?.message;
			}
		};
		if (nested) await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, write));
		else await api.slothlet.context.run.self({}, write);
		peek = api.data.peek();
		return { code, peek };
	}

	it("the plain api answers the own write", async () => {
		await make();
		const seen = writePlain();
		expect(seen.code).toBe(denied ? DENIED : OK);
		expect(seen.peek).toBe(denied ? 0 : 3);
		expect(api.data.obj.store).toBe(1);
	});

	it("the plain api answers the inheriting write", async () => {
		await make();
		let code = OK;
		try {
			SHAPES.heir(api);
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(denied ? DENIED : OK);
		expect(api.data.peek()).toBe(denied ? 0 : 4);
		expect(api.data.obj.store).toBe(1);
	});

	it("a run.self answers the own write", async () => {
		await make();
		const seen = await writeInRun(false);
		expect(seen.code).toBe(denied ? DENIED : OK);
		expect(seen.peek).toBe(denied ? 0 : 3);
		expect(api.data.obj.store).toBe(1);
	});

	it("a run.self answers the inheriting write", async () => {
		await make();
		let code = OK;
		await api.slothlet.context.run.self({}, (view) => {
			try {
				SHAPES.heir(view);
			} catch (error) {
				code = error?.code ?? error?.message;
			}
		});
		expect(code).toBe(denied ? DENIED : OK);
		expect(api.data.peek()).toBe(denied ? 0 : 4);
		expect(api.data.obj.store).toBe(1);
	});

	it("a nested run.self answers the own write", async () => {
		await make();
		const seen = await writeInRun(true);
		expect(seen.code).toBe(denied ? DENIED : OK);
		expect(seen.peek).toBe(denied ? 0 : 3);
		expect(api.data.obj.store).toBe(1);
	});

	it("a nested run.self answers the inheriting write", async () => {
		await make();
		let code = OK;
		await api.slothlet.context.run.self({}, () =>
			api.slothlet.context.run.self({}, (view) => {
				try {
					SHAPES.heir(view);
				} catch (error) {
					code = error?.code ?? error?.message;
				}
			})
		);
		expect(code).toBe(denied ? DENIED : OK);
		expect(api.data.peek()).toBe(denied ? 0 : 4);
		expect(api.data.obj.store).toBe(1);
	});
});

describe.each(CONFIGS)("a write of the setter the module added after the build under $name", ({ rules, denied }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Make an instance under the row's rules, with the data module mounted and its nodes loaded, then have the
	 * module add its setter to the object the node was built from.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({
			base: BASE,
			mode: "eager",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.slothlet.api.add("data", DATA);
		await api.data.obj;
		await api.data.late.obj;
		await api.data.peek;
		api.data.late.install();
		return api;
	}

	it("the host's write answers per the rule", async () => {
		await make();
		let code = OK;
		try {
			api.data.late.obj.v = 3;
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(denied ? DENIED : OK);
		expect(api.data.late.obj.store).toBe(denied ? 1 : 3);
	});

	it("the owning module's write answers per the rule", async () => {
		await make();
		let code = OK;
		try {
			api.data.late.writeSelf();
		} catch (error) {
			code = error?.code ?? error?.message;
		}
		expect(code).toBe(denied ? DENIED : OK);
		expect(api.data.late.obj.store).toBe(denied ? 1 : 5);
	});
});
