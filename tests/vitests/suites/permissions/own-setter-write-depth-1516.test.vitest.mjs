/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-depth-1516.test.vitest.mjs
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
 * @fileoverview A host write to a node's own setter is answered the same at every depth (#1516): a setter that
 * writes nothing on the api runs wherever the write is made — on the plain api, in a `run.self` and in a nested one —
 * under every rule set, and a refused write changes nothing.
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object with a data member `store` and a setter `w` that
 * writes only the module's own state (`CL`), so the write it makes never re-enters the node's traps: nothing else
 * decides it. The host writes it on the node itself (`own`) and through an object that inherits from it (`heir`),
 * outside any run, inside a `run.self`, and inside a `run.self` opened in a `run.self` — the same setter, the same
 * answer. A rule that denies every data write, a rule that denies the node's own writes, and no rule at all leave
 * the write as it is, and the module's state takes the value while the node's store stays as it was. The eager and
 * lazy answers agree, so the suite runs the eager async instance.
 * @module tests/vitests/suites/permissions/own-setter-write-depth-1516
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-depth-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");

const OK = "ok";

const DATA_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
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
 * The rules each row runs under: no rule at all, a deny on every data write, a deny on the writes the node's own
 * callers make, and a deny on every data write with the node's own callers allowed.
 * @type {Array<{name: string, rules: Array<object>, denied: boolean}>}
 */
const CONFIGS = [
	{ name: "no rules", rules: [] },
	{ name: "a deny on every data write", rules: [{ caller: "**", target: "data.**:write", effect: "deny" }] },
	{ name: "a deny on the node's own writes", rules: [{ caller: "data.**", target: "data.**:write", effect: "deny" }] },
	{
		name: "a deny on every data write, the node's own callers allowed",
		rules: [
			{ caller: "**", target: "data.**:write", effect: "deny" },
			{ caller: "data.**", target: "data.**:write", effect: "allow" }
		]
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
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("a host write to a node's own setter under $name", ({ rules }) => {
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
		expect(seen.code).toBe(OK);
		expect(seen.peek).toBe(3);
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
		expect(code).toBe(OK);
		expect(api.data.peek()).toBe(4);
		expect(api.data.obj.store).toBe(1);
	});

	it("a run.self answers the own write", async () => {
		await make();
		const seen = await writeInRun(false);
		expect(seen.code).toBe(OK);
		expect(seen.peek).toBe(3);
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
		expect(code).toBe(OK);
		expect(api.data.peek()).toBe(4);
		expect(api.data.obj.store).toBe(1);
	});

	it("a nested run.self answers the own write", async () => {
		await make();
		const seen = await writeInRun(true);
		expect(seen.code).toBe(OK);
		expect(seen.peek).toBe(3);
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
		expect(code).toBe(OK);
		expect(api.data.peek()).toBe(4);
		expect(api.data.obj.store).toBe(1);
	});
});
