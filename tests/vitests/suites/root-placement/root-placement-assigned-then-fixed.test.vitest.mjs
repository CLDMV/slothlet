/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-assigned-then-fixed.test.vitest.mjs
 *	@Date: 2026-12-19T14:57:31-08:00 (1797721051)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:56:15-08:00 (1798070175)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member the host assigns on the api root and then makes read-only and non-configurable (#1750, #1717).
 * @description
 * docs/PERMISSIONS.md recommends assigning an object member first and fixing it afterwards
 * (`api.k2 = o; Object.defineProperty(api, "k2", { writable: false, configurable: false })`). On an object root and a
 * function root alike, the fixing definition is taken and the member is then read-only and non-configurable; the value
 * read back from it, and its own descriptor, defined again are taken, and a new value answers `false`, as on a plain
 * object or function. Eager and lazy, async and live, permissions off and on.
 *
 * Fixtures: `api_tests/api_test_root_placement/base`, and `tmp/root-placement-assigned-then-fixed/root` (written at run
 * time: a default function).
 *
 * @module tests/vitests/suites/root-placement/root-placement-assigned-then-fixed
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");
const FUNCTION_ROOT = path.join(process.cwd(), "tmp", "root-placement-assigned-then-fixed", "root");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

beforeAll(() => {
	mkdirSync(FUNCTION_ROOT, { recursive: true });
	writeFileSync(path.join(FUNCTION_ROOT, "root.mjs"), `export default function root() {\n\treturn "root";\n}\n`);
});

afterAll(() => {
	rmSync(path.dirname(FUNCTION_ROOT), { recursive: true, force: true });
});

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

/** The roots each row runs on: the base to load, and the plain twin of its root. */
const ROOTS = {
	"an object root": { base: () => path.join(FIXTURE, "base"), twin: () => ({}) },
	"a function root": {
		base: () => FUNCTION_ROOT,
		twin: () =>
			function root() {
				return "root";
			}
	}
};

/**
 * Assign `k2` an object, fix it, then define it again: with the value read back, its own descriptor, and a new value.
 * @param {object|Function} target - The api, or a plain twin.
 * @returns {Array<*>} What each definition answered, the member's `writable` and `configurable`, and what it holds.
 */
function assignedThenFixed(target) {
	target.k2 = { v: 1 };
	const answers = [
		answer(() => Reflect.defineProperty(target, "k2", { writable: false, configurable: false })),
		answer(() => Reflect.defineProperty(target, "k2", { value: target.k2 })),
		answer(() => Reflect.defineProperty(target, "k2", Object.getOwnPropertyDescriptor(target, "k2"))),
		answer(() => Reflect.defineProperty(target, "k2", { value: { v: 2 } })),
		answer(() => Reflect.defineProperty(target, "k2", { writable: true }))
	];
	const descriptor = Object.getOwnPropertyDescriptor(target, "k2");
	return [...answers, descriptor.writable, descriptor.configurable, target.k2.v];
}

describe.each(MATRIX)(
	"a root member assigned, then fixed — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		describe.each(Object.entries(ROOTS))("%s", (_name, root) => {
			it("takes the fixing definition and holds the member read-only and non-configurable, as its plain twin", async () => {
				const config = { base: root.base(), mode, runtime, silent: true, api: { mutations: { freeze: true } } };
				if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
				api = await slothlet(config);
				const twin = assignedThenFixed(root.twin());
				expect(twin).toEqual([true, true, true, false, false, false, false, 1]);
				expect(assignedThenFixed(api)).toEqual(twin);
			});

			it("Object.defineProperty fixes the member without throwing, as on its plain twin", async () => {
				const config = { base: root.base(), mode, runtime, silent: true, api: { mutations: { freeze: true } } };
				if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
				api = await slothlet(config);
				const fix = (target) => {
					target.k2 = { v: 1 };
					Object.defineProperty(target, "k2", { writable: false, configurable: false });
					return Object.isFrozen(target)
						? "frozen"
						: [Object.getOwnPropertyDescriptor(target, "k2").writable, Reflect.set(target, "k2", 3)];
				};
				expect(fix(api)).toEqual(fix(root.twin()));
			});
		});
	}
);
