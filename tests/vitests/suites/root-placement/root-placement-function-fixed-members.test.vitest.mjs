/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-function-fixed-members.test.vitest.mjs
 *	@Date: 2026-12-19T13:40:10-08:00 (1797716410)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:56:16-08:00 (1798070176)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function root's own fixed members — `toString`, `prototype`, `name`, `length` — defined as on a plain
 * function (#1737, #1717).
 * @description
 * A fixed definition giving a function root's own `toString` or `prototype` a new value takes it, as a plain function
 * does; while the permission system is on, a new object or function fixed in one step is refused with
 * `PERMISSION_MEMBER_FIXED_OBJECT` and the member keeps its value, as docs/PERMISSIONS.md ("Frozen and sealed api
 * nodes") says. Once a member is fixed, the value read back from the root (or its descriptor) defined again is taken,
 * and a new value answers `false`, with permissions off and on, as on a plain function. Eager and lazy, async and live.
 *
 * Fixture: `tmp/root-placement-function-fixed-members/root` (written at run time: a default function holding its own
 * non-enumerable `toString`).
 *
 * @module tests/vitests/suites/root-placement/root-placement-function-fixed-members
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const FUNCTION_ROOT = path.join(process.cwd(), "tmp", "root-placement-function-fixed-members", "root");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

const OWN_TO_STRING = `Object.defineProperty(root, "toString", {
	value: function toString() {
		return "custom";
	},
	writable: true,
	enumerable: false,
	configurable: true
});`;

beforeAll(() => {
	mkdirSync(FUNCTION_ROOT, { recursive: true });
	writeFileSync(
		path.join(FUNCTION_ROOT, "root.mjs"),
		`export default function root() {\n\treturn "root";\n}\n${OWN_TO_STRING}\nexport function named() {\n\treturn "named";\n}\n`
	);
});

afterAll(() => {
	rmSync(path.dirname(FUNCTION_ROOT), { recursive: true, force: true });
});

/**
 * A plain function shaped as the function root's: its own non-enumerable `toString`.
 * @returns {Function} The twin.
 */
function functionTwin() {
	const twin = function root() {
		return "root";
	};
	Object.defineProperty(twin, "toString", {
		value: function toString() {
			return "custom";
		},
		writable: true,
		enumerable: false,
		configurable: true
	});
	return twin;
}

/**
 * Run a change, answering what it returned or the code of what it threw.
 * @param {function(): *} change - The change.
 * @returns {*} Its answer.
 */
function answer(change) {
	try {
		return change();
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}

describe.each(MATRIX)("a function root's fixed members — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;
	const on = permissions === "on";

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load() {
		const config = { base: FUNCTION_ROOT, mode, runtime, silent: true, api: { mutations: { freeze: true } } };
		if (on) config.permissions = { mode: "on", policy: "allow" };
		api = await slothlet(config);
	}

	it("a fixed definition of a new toString takes it as a plain function does (refused as a fixed object with permissions on)", async () => {
		await load();
		const given = (target) => {
			const fn = function toString() {
				return "given";
			};
			return [
				answer(() => Reflect.defineProperty(target, "toString", { value: fn, writable: false, configurable: false })),
				target.toString === fn,
				target.toString()
			];
		};
		if (on) expect(given(api)).toEqual(["PERMISSION_MEMBER_FIXED_OBJECT", false, "custom"]);
		else expect(given(api)).toEqual(given(functionTwin()));
	});

	it("a fixed definition of a new toString after a read of it takes it as a plain function does (refused with permissions on)", async () => {
		await load();
		const given = (target) => {
			void target.toString;
			const fn = function toString() {
				return "given";
			};
			return [
				answer(() => Reflect.defineProperty(target, "toString", { value: fn, writable: false, configurable: false })),
				target.toString === fn
			];
		};
		if (on) expect(given(api)).toEqual(["PERMISSION_MEMBER_FIXED_OBJECT", false]);
		else expect(given(api)).toEqual(given(functionTwin()));
	});

	it("a fixed definition of a new prototype takes it as a plain function does (refused as a fixed object with permissions on)", async () => {
		await load();
		const given = (target) => {
			const before = target.prototype;
			const proto = { given: true };
			return [
				answer(() => Reflect.defineProperty(target, "prototype", { value: proto, writable: false, configurable: false })),
				target.prototype === proto,
				target.prototype === before
			];
		};
		if (on) expect(given(api)).toEqual(["PERMISSION_MEMBER_FIXED_OBJECT", false, true]);
		else expect(given(api)).toEqual(given(functionTwin()));
	});

	it("a writable prototype given a new value, then fixed with another, takes it as a plain function does (refused with permissions on)", async () => {
		await load();
		const given = (target) => {
			const first = {};
			const second = { given: true };
			return [
				answer(() => Reflect.defineProperty(target, "prototype", { value: first, writable: true })),
				answer(() => Reflect.defineProperty(target, "prototype", { value: second, writable: false })),
				target.prototype === second
			];
		};
		if (on) expect(given(api)).toEqual([true, "PERMISSION_MEMBER_FIXED_OBJECT", false]);
		else expect(given(api)).toEqual(given(functionTwin()));
	});

	it("a fixed toString takes the value read back from it, and its own descriptor, again", async () => {
		await load();
		const again = (target) => [
			answer(() => Reflect.defineProperty(target, "toString", { writable: false, configurable: false })),
			answer(() => Reflect.defineProperty(target, "toString", { value: target.toString })),
			answer(() => Reflect.defineProperty(target, "toString", Object.getOwnPropertyDescriptor(target, "toString"))),
			answer(() => Reflect.defineProperty(target, "toString", { value: target.toString, writable: false, configurable: false })),
			target.toString()
		];
		expect(again(api)).toEqual(again(functionTwin()));
		expect(again(api)).toEqual([true, true, true, true, "custom"]);
	});

	it("a fixed toString answers false to a new value, as a plain function does", async () => {
		await load();
		const refused = (target) => [
			answer(() => Reflect.defineProperty(target, "toString", { writable: false, configurable: false })),
			answer(() => Reflect.defineProperty(target, "toString", { value: function other() {} })),
			answer(() => Reflect.defineProperty(target, "toString", { value: {} })),
			answer(() => Reflect.defineProperty(target, "toString", { configurable: true })),
			target.toString()
		];
		expect(refused(api)).toEqual(refused(functionTwin()));
		expect(refused(api)).toEqual([true, false, false, false, "custom"]);
	});

	it("a read-only prototype takes the value read back from it, and its own descriptor, again", async () => {
		await load();
		const again = (target) => [
			answer(() => Reflect.defineProperty(target, "prototype", { writable: false })),
			answer(() => Reflect.defineProperty(target, "prototype", { value: target.prototype })),
			answer(() => Reflect.defineProperty(target, "prototype", Object.getOwnPropertyDescriptor(target, "prototype"))),
			answer(() => Reflect.defineProperty(target, "prototype", { value: {} }))
		];
		expect(again(api)).toEqual(again(functionTwin()));
		expect(again(api)).toEqual([true, true, true, false]);
	});

	it("a fixed name or length answers false to an object value, as a plain function does", async () => {
		await load();
		const refused = (target) => [
			answer(() => Reflect.defineProperty(target, "name", { configurable: false })),
			answer(() => Reflect.defineProperty(target, "length", { configurable: false })),
			answer(() => Reflect.defineProperty(target, "name", { value: {} })),
			answer(() => Reflect.defineProperty(target, "length", { value: {} })),
			answer(() => Reflect.defineProperty(target, "name", { value: target.name })),
			target.name,
			target.length
		];
		expect(refused(api)).toEqual(refused(functionTwin()));
	});

	it("Object.defineProperty throws the language's TypeError for a refused definition of a fixed name, as on a plain function", async () => {
		await load();
		const strict = (target) => {
			Object.defineProperty(target, "name", { configurable: false });
			try {
				Object.defineProperty(target, "name", { value: {} });
				return "defined";
			} catch (error) {
				return [error.constructor === TypeError, error.code ?? null];
			}
		};
		expect(strict(api)).toEqual(strict(functionTwin()));
	});
});
