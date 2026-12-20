/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-fixed-accessor.test.vitest.mjs
 *	@Date: 2026-12-19T10:53:51-08:00 (1797706431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:08:54-08:00 (1797718134)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A non-configurable accessor defined on the api root, with permissions on, is refused with a named error
 * whose message says to define it configurable and then close the root (#1717, #1597). The refusal rows are
 * `it.fails` until the error's code is named by the #1597 work and built into the root's placement path. A configurable
 * accessor still works, and with permissions off a fixed one is defined as in plain JavaScript. Eager and lazy, async
 * and live.
 *
 * Fixture: `api_tests/api_test_root_placement`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const FIXED = { get: () => "got", configurable: false, enumerable: true };
const DEFINE = {
	defineProperty: (target, key, descriptor) => Object.defineProperty(target, key, descriptor),
	reflectDefine: (target, key, descriptor) => Reflect.defineProperty(target, key, descriptor),
	defineProperties: (target, key, descriptor) => Object.defineProperties(target, { [key]: descriptor })
};

describe.each(MATRIX)("a fixed accessor on the api root — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load(permissions) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, permissions });
		return api;
	}

	for (const route of Object.keys(DEFINE)) {
		it.fails(`refuses it by ${route} with permissions on, and nothing lands (its error code comes with #1597)`, async () => {
			await load({ mode: "on", policy: "allow" });
			expect(() => DEFINE[route](api, "fixedAcc", FIXED)).toThrow(TypeError);
			expect("fixedAcc" in api).toBe(false);
		});
	}

	it.fails(
		"refuses it in Object.defineProperties alongside a configurable one, and neither lands (its error code comes with #1597)",
		async () => {
			await load({ mode: "on", policy: "allow" });
			expect(() =>
				Object.defineProperties(api, { fixedAcc: FIXED, plain: { value: 1, writable: true, enumerable: true, configurable: true } })
			).toThrow(TypeError);
			expect("fixedAcc" in api).toBe(false);
			expect("plain" in api).toBe(false);
		}
	);

	it("refuses module code defining one through self, and nothing lands", async () => {
		await load({ mode: "on", policy: "allow" });
		expect(api.act.defineAccessor("fixedAcc", false)).not.toBe("done");
		expect("fixedAcc" in api).toBe(false);
	});

	it.each(Object.keys(DEFINE))("a configurable accessor defined by %s reads its getter, with permissions on", async (route) => {
		await load({ mode: "on", policy: "allow" });
		DEFINE[route](api, "acc", { get: () => "got", configurable: true, enumerable: true });
		expect(api.acc).toBe("got");
		expect(Object.keys(api)).toContain("acc");
	});

	it("with permissions off, a fixed accessor is defined as on a plain object", async () => {
		await load(undefined);
		const twin = {};
		for (const target of [api, twin]) Object.defineProperty(target, "fixedAcc", FIXED);
		expect(api.fixedAcc).toBe(twin.fixedAcc);
		expect(Object.getOwnPropertyDescriptor(api, "fixedAcc").configurable).toBe(false);
	});
});
