/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-code-setter-write.test.vitest.mjs
 *	@Date: 2026-12-23T19:00:00-08:00 (1798081200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:00:00-08:00 (1798081200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write of a module's setter made by module code is refused under a write deny, also inside a run the host opened.
 *
 * @description
 * Fixture (written at run time): the module `data` exports an object with a setter that writes its own member, a class
 * instance whose prototype holds such a setter, an array with one, a setter that writes another module's node, and functions
 * that write; the module `writer` writes the first two, directly and in a `run.self` it opens.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": the code making the write is held to the rules,
 * whoever opened the run around it. A write deny refuses it with `PERMISSION_DENIED`; a write of another module's node with
 * no write grant is refused by ownership with `LOOSE_SET_NOT_OWNED`. Host calls of a function that writes are the module's
 * write.
 * @module tests/vitests/suites/permissions/module-code-setter-write
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-code-setter-write");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const WRITER = path.join(ROOT, "writer");

const DATA_MJS = `import { self } from "@cldmv/slothlet/runtime";
export const obj = {
	store: 1,
	set v(value) {
		this.store = value;
	},
	set cross(value) {
		self.writer.bag.x = value;
	}
};
class Holder {
	store = 1;
	set q(value) {
		this.store = value;
	}
}
export const inst = new Holder();
export const arr = Object.defineProperty([1], "own", {
	set(value) {
		this.store = value;
	},
	enumerable: true,
	configurable: true
});
arr.store = 1;
export function writes() {
	self.data.obj.store = 9;
}
export function writeArr(value) {
	self.data.arr.own = value;
}
`;
const WRITER_MJS = `import { self } from "@cldmv/slothlet/runtime";
export const bag = { x: 0 };
function write(view, shape) {
	try {
		if (shape === "own") view.data.obj.v = 5;
		else view.data.inst.q = 7;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}
export function act(shape) {
	return write(self, shape);
}
export async function openSelf(shape) {
	return self.slothlet.context.run.self({}, (view) => write(view, shape));
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, WRITER]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(WRITER, "writer.mjs"), WRITER_MJS);
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a write gave, or the code it threw.
 * @param {function(): *} fn - The write.
 * @returns {string} `"ok"`, or the code of what it threw.
 */
function codeOf(fn) {
	try {
		fn();
		return "ok";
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
])("module code writing a module's setter %s/%s/%s", (runtime, mode, attribution) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "**", target: "data.**:write", effect: "deny" }],
				caller: { attribution }
			}
		});
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("writer", WRITER);
		await api.data.obj;
		await api.data.inst;
		await api.data.arr;
		await api.data.writes;
		await api.writer.act;
		await api.writer.openSelf;
	});
	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	describe.each(["own", "proto"])("another module writing the %s setter", (shape) => {
		/** @returns {number} What the instance holds. */
		const held = () => (shape === "own" ? api.data.obj.store : api.data.inst.store);

		it("is refused when it writes directly", async () => {
			expect({ code: await api.writer.act(shape), held: held() }).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("is refused in a run.self it opens", async () => {
			expect({ code: await api.writer.openSelf(shape), held: held() }).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("is refused in a run.self it opens inside one the host opened", async () => {
			const code = await api.slothlet.context.run.self({}, () => api.writer.openSelf(shape));
			expect({ code, held: held() }).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});
	});

	const PLACES = [
		["on the plain api", (write) => write(api)],
		["in a run.self", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		[
			"in a run.self nested in another",
			(write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))
		]
	];

	describe.each(PLACES)("%s", (_where, from) => {
		it("refuses a function of the module that writes, called by the host", async () => {
			const seen = await from((view) => ({ code: codeOf(() => view.data.writes()), held: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("refuses the module's own write of an array's setter", async () => {
			const seen = await from((view) => ({ code: codeOf(() => view.data.writeArr(7)), held: view.data.arr.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
		});

		it("refuses a setter's write of another module's node", async () => {
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.cross = 3)), held: view.writer.bag.x }));
			expect(seen).toEqual({ code: "LOOSE_SET_NOT_OWNED", held: 0 });
		});
	});
});
