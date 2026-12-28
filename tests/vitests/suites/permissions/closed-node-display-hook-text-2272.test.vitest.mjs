/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/closed-node-display-hook-text-2272.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The print hook of a closed node answers a module only text.
 *
 * A node the host froze, sealed or closed to extensions, and a node over a value its module froze, is read by a module
 * through a view. That view's own `util.inspect` hook follows the same rule as any node's
 * (docs/PERMISSIONS.md, "a node's own `util.inspect` hook answers a module only text"): a string, with the `inspect`
 * the module passes never called, whoever calls the hook later.
 * @module tests/vitests/suites/permissions/closed-node-display-hook-text-2272
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { Console } from "node:console";
import { Writable } from "node:stream";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("closed-node-display-hook");
let rowCounter = 0;

const FILES = {
	"vault/obj.mjs": 'export default { pub: "SHOWN", fn() { return "CALLED"; } };\n',
	"vault/inst.mjs": 'class K { pub = "SHOWN"; fn() { return "CALLED"; } }\nexport default new K();\n',
	"vault/frozenobj.mjs": 'export default Object.freeze({ pub: "SHOWN", fn() { return "CALLED"; } });\n',
	"vault/frozeninst.mjs": 'class K { pub = "SHOWN"; fn() { return "CALLED"; } }\nexport default Object.freeze(new K());\n',
	"vault/arr.mjs": 'export default ["SECRET1", { deep: "SECRET2" }];\n',
	"vault/frozenarr.mjs": 'export default Object.freeze(["SECRET1", { deep: "SECRET2" }]);\n',
	"reader.mjs": `import util from "node:util";
import { Console } from "node:console";
import { Writable } from "node:stream";
import { self } from "@cldmv/slothlet/runtime";

export function ask(name) {
	const node = self.vault[name];
	const given = [];
	const answer = node[util.inspect.custom].call(node, 4, {}, (value) => {
		given.push(value);
		return "CAPTURED";
	});
	return { type: typeof answer, given: given.length, answer: String(answer) };
}

export function printHeld(name) {
	const held = self.vault[name];
	return [held, { name: "own", it: held }, [1, held]].map((value) => util.inspect(value));
}

export function logHeld(name) {
	const held = self.vault[name];
	let text = "";
	const stdout = new Writable({
		write(chunk, encoding, done) {
			text += chunk;
			done();
		}
	});
	const out = new Console({ stdout, colorMode: false });
	for (const value of [held, { name: "own", it: held }, [1, held]]) out.log(value);
	return text;
}

export function askStyled(name) {
	const seen = [];
	const stylize = (value, style) => {
		seen.push([value, style]);
		return value;
	};
	try {
		return { answer: self.vault[name][util.inspect.custom](2, { stylize }, util.inspect), seen };
	} catch (error) {
		return { code: error.code, seen };
	}
}

export function askDirect(name) {
	try {
		return self.vault[name][util.inspect.custom](2, {}, util.inspect);
	} catch (error) {
		return error.code;
	}
}

export function give(name, box) {
	box.hook = self.vault[name][util.inspect.custom];
}
`
};

/** How the host closes a node; "none" leaves it as its module exported it. */
const CASES = [
	...["obj", "inst"].flatMap((name) => ["none", "freeze", "seal", "preventExtensions"].map((close) => ({ name, close }))),
	...["frozenobj", "frozeninst"].map((name) => ({ name, close: "none" }))
];

/**
 * Write a row's own copy of the fixture, so the modules its instance loads are objects no other row reads.
 * @returns {string} The row's base folder.
 */
function makeBase() {
	const base = join(ROOT, `row-${rowCounter++}`);
	mkdirSync(join(base, "vault"), { recursive: true });
	for (const [name, source] of Object.entries(FILES)) writeFileSync(join(base, name), source);
	return base;
}

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/** An array the host closes, one way each, and one its module froze. */
const ARRAY_CASES = [
	...["freeze", "seal", "preventExtensions"].map((close) => ({ name: "arr", close })),
	{ name: "frozenarr", close: "none" }
];

const CELLS = ["async", "live"].flatMap((runtime) => ["eager", "lazy"].map((mode) => ({ runtime, mode })));

describe.each(CELLS)("the print hook of a closed node $runtime/$mode", ({ runtime, mode }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	async function make(name, close) {
		api = await slothlet({ base: makeBase(), runtime, mode, silent: true, permissions: { mode: "on", policy: "allow" } });
		await api.vault[name].fn();
		if (close !== "none") Object[close](api.vault[name]);
	}

	describe.each(CASES)("$name closed by $close", ({ name, close }) => {
		it("answers a module's ask with text and never calls the inspect it passes", async () => {
			await make(name, close);
			const result = await api.reader.ask(name);
			expect(result.type).toBe("string");
			expect(result.given).toBe(0);
			expect(result.answer).toContain("SHOWN");
		});

		it("answers with text when the host calls the hook a module read", async () => {
			await make(name, close);
			const box = {};
			await api.reader.give(name, box);
			const given = [];
			const answer = box.hook.call(null, 4, {}, (value) => {
				given.push(value);
				return "CAPTURED";
			});
			expect(typeof answer).toBe("string");
			expect(given).toHaveLength(0);
		});

		it("prints the node's members for the host in a run", async () => {
			await make(name, close);
			expect(await api.slothlet.context.run({}, () => util.inspect(api.vault[name]))).toContain("SHOWN");
		});
	});
});

describe.each(CELLS)("the print of a closed array a module is denied $runtime/$mode", ({ runtime, mode }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	async function make(name, close) {
		const rules = [{ caller: "reader.**", target: `vault.${name}.**`, effect: "deny" }];
		api = await slothlet({ base: makeBase(), runtime, mode, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.vault[name];
		void api.vault[name][0];
		await api.vault[name];
		if (close !== "none") Object[close](api.vault[name]);
	}

	/**
	 * What the module may read of the array, in the module's own values: the first element is a denied value, the second
	 * an object with no readable member.
	 * @returns {Array<*>} The array alone, in an object and in an array.
	 */
	function readable() {
		const left = [];
		left[1] = {};
		const shown = new Proxy(left, {});
		return [shown, { name: "own", it: shown }, [1, shown]];
	}

	describe.each(ARRAY_CASES)("$name closed by $close", ({ name, close }) => {
		it("prints without the elements, alone and inside the module's own values, in a run and outside", async () => {
			await make(name, close);
			const expected = readable().map((value) => util.inspect(value));
			expect(await api.reader.printHeld(name)).toEqual(expected);
			expect(await api.slothlet.context.run({}, () => api.reader.printHeld(name))).toEqual(expected);
		});

		it("is logged by console.log without the elements, in a run and outside", async () => {
			await make(name, close);
			let expected = "";
			const stdout = new Writable({
				write(chunk, encoding, done) {
					expected += chunk;
					done();
				}
			});
			const out = new Console({ stdout, colorMode: false });
			for (const value of readable()) out.log(value);
			expect(await api.reader.logHeld(name)).toBe(expected);
			expect(await api.slothlet.context.run({}, () => api.reader.logHeld(name))).toBe(expected);
		});

		it("hands a stylize the module passes only strings, with no denied value", async () => {
			await make(name, close);
			const outside = await api.reader.askStyled(name);
			expect(typeof outside.answer).toBe("string");
			expect(outside.seen.length).toBeGreaterThan(0);
			const inRun = await api.slothlet.context.run({}, () => api.reader.askStyled(name));
			for (const { answer = "", code, seen } of [outside, inRun]) {
				if (code !== undefined) expect(code).toBe("PERMISSION_DENIED");
				expect(typeof answer).toBe("string");
				expect(seen.flat().every((part) => typeof part === "string")).toBe(true);
				expect(`${answer} ${seen.flat().join(" ")}`).not.toContain("SECRET");
			}
		});

		it("refuses the module's own call of the print hook", async () => {
			await make(name, close);
			expect(await api.reader.askDirect(name)).toBe("PERMISSION_DENIED");
		});
	});
});
