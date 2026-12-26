/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-hook-rewrite-after-delete.test.vitest.mjs
 *	@Date: 2026-12-22T18:33:42-08:00 (1797993222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T18:49:40-08:00 (1797994180)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A hook written or defined again after a delete prints again, and the root's reads after a delete
 * answer as plain JS does (#2221).
 *
 * @description
 * ```js
 * api.a = [1, 2];
 * api.a[util.inspect.custom] = () => "Z";
 * delete api.a[util.inspect.custom];
 * api.a[util.inspect.custom] = () => "Y";
 * util.inspect(api.a); // printed [ 1, 2 ]; plain JS prints Y
 * ```
 *
 * Every row compares against a plain value put through the same write, delete and write, across eager and lazy,
 * async and live, and the four permission modes, plus a partial run. The root rows check `in`, the descriptor,
 * `ownKeys` and the symbol listing after a write and a delete, on the object root and the function root.
 * @module tests/vitests/suites/api-manager/inspect-hook-rewrite-after-delete
 */
import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const SYM = util.inspect.custom;

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of [undefined, "off", "on", "disabled"]) {
			CONFIGS.push({ name: `${mode}/${runtime}/permissions ${permissions ?? "none"}`, mode, runtime, permissions });
		}
	}
}

/**
 * Write a base whose api root is an object (a member file) or a function (a root function plus a member file).
 * @param {string} dir - The base directory.
 * @param {boolean} fn - Whether the root is a function.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir, fn) {
	await mkdir(dir, { recursive: true });
	if (fn) await writeFile(path.join(dir, "root.mjs"), "export default function root() {\n\treturn 1;\n}\n", "utf8");
	await writeFile(path.join(dir, "one.mjs"), "export const one = 1;\n", "utf8");
	return dir;
}

/** The member shapes: a fresh plain value for each. */
const SHAPES = [
	{ name: "array", make: () => [1, 2] },
	{ name: "object", make: () => ({ keep: 1 }) },
	{ name: "function", make: () => Object.assign(function f() {}, { keep: 1 }) }
];

/** Ways to put the hook on a value. */
const PUTS = [
	{
		name: "write",
		put: (target, hook) => {
			target[SYM] = hook;
		}
	},
	{
		name: "define",
		put: (target, hook) => {
			Object.defineProperty(target, SYM, { value: hook, writable: true, enumerable: true, configurable: true });
		}
	}
];

describe.each(CONFIGS)("a hook put again after a delete (#2221) > $name", ({ mode, runtime, permissions }) => {
	let base;
	let api;

	beforeEach(async () => {
		base = await writeBase(
			path.join("tmp", "inspect-hook-rewrite-after-delete", `${mode}-${runtime}-${permissions}-${process.pid}-${Date.now()}`),
			false
		);
		const options = { base, mode, runtime, silent: true };
		if (permissions !== undefined) options.permissions = { mode: permissions };
		api = await slothlet(options);
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	describe.each(SHAPES)("$name member", (shape) => {
		describe.each(PUTS)("first write, then $name again", (second) => {
			it("prints the new hook as the plain value does", () => {
				const plain = shape.make();
				plain[SYM] = () => "Z";
				delete plain[SYM];
				second.put(plain, () => "Y");
				api.m = shape.make();
				api.m[SYM] = () => "Z";
				expect(delete api.m[SYM]).toBe(true);
				second.put(api.m, () => "Y");
				expect(util.inspect(api.m)).toBe(util.inspect(plain));
				expect(util.inspect(api.m)).toBe("Y");
				expect(SYM in api.m).toBe(true);
				expect(typeof Object.getOwnPropertyDescriptor(api.m, SYM)?.value).toBe("function");
				expect(Object.getOwnPropertySymbols(api.m)).toContain(SYM);
			});
		});

		it("a delete after the second hook prints as the plain value does", () => {
			const plain = shape.make();
			plain[SYM] = () => "Z";
			delete plain[SYM];
			plain[SYM] = () => "Y";
			delete plain[SYM];
			api.m = shape.make();
			api.m[SYM] = () => "Z";
			delete api.m[SYM];
			api.m[SYM] = () => "Y";
			expect(delete api.m[SYM]).toBe(true);
			expect(util.inspect(api.m)).toBe(util.inspect(plain));
			expect(SYM in api.m).toBe(false);
		});
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
])("a partial run's view, a hook put again after a delete (#2221) > $mode / $runtime", ({ mode, runtime }) => {
	let base;
	let api;

	beforeEach(async () => {
		base = await writeBase(
			path.join("tmp", "inspect-hook-rewrite-after-delete", `run-${mode}-${runtime}-${process.pid}-${Date.now()}`),
			false
		);
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it.each(SHAPES)("$name member prints the new hook as the plain value does", async (shape) => {
		const plain = shape.make();
		plain[SYM] = () => "Z";
		delete plain[SYM];
		plain[SYM] = () => "Y";
		api.m = shape.make();
		api.m[SYM] = () => "Z";
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => {
				expect(Reflect.deleteProperty(view.m, SYM)).toBe(true);
				view.m[SYM] = () => "Y";
				expect(util.inspect(view.m)).toBe(util.inspect(plain));
				expect(SYM in view.m).toBe(true);
				expect(typeof Object.getOwnPropertyDescriptor(view.m, SYM)?.value).toBe("function");
				expect(Object.getOwnPropertySymbols(view.m)).toContain(SYM);
			}
		});
		expect(util.inspect(api.m)).toBe("Y");
	});
});

describe.each(CONFIGS)("the root's reads after a write and a delete (#2221) > $name", ({ mode, runtime, permissions }) => {
	describe.each([
		{ name: "object root", fn: false },
		{ name: "function root", fn: true }
	])("$name", ({ fn }) => {
		let base;
		let api;

		beforeEach(async () => {
			base = await writeBase(
				path.join("tmp", "inspect-hook-rewrite-after-delete", `root-${fn}-${mode}-${runtime}-${permissions}-${process.pid}-${Date.now()}`),
				fn
			);
			const options = { base, mode, runtime, silent: true };
			if (permissions !== undefined) options.permissions = { mode: permissions };
			api = await slothlet(options);
		});

		afterEach(async () => {
			await api?.shutdown?.();
			api = undefined;
			if (base !== undefined) await rm(base, { recursive: true, force: true });
			base = undefined;
		});

		it("in, the descriptor, ownKeys and the symbol listing answer as the plain value's do", () => {
			const plain = fn ? function root() {} : {};
			plain[SYM] = () => "Z";
			delete plain[SYM];
			api[SYM] = () => "Z";
			expect(delete api[SYM]).toBe(true);
			expect(SYM in api).toBe(SYM in plain);
			expect(SYM in api).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, SYM)).toBeUndefined();
			expect(Reflect.ownKeys(api)).not.toContain(SYM);
			expect(Object.getOwnPropertySymbols(api)).not.toContain(SYM);
			expect(Reflect.ownKeys(plain)).not.toContain(SYM);
		});
	});
});
