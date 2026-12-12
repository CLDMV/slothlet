/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/instance-method-after-prototype-change.test.vitest.mjs
 *	@Date: 2026-12-08T02:45:54-08:00 (1796726754)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T02:53:21-08:00 (1796727201)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance a leaf returns runs the method its class has now, as in plain JavaScript (#1216).
 *
 * @description
 * The wrapper around a returned class instance cached each method it first read. A later assignment to the prototype,
 * a `defineProperty` on it, or a shadowing own property set from inside the module left the cached method in place, so the
 * instance kept running the old function. Expected values come from a plain-JavaScript twin of the fixture.
 *
 * @module tests/vitests/suites/helpers/instance-method-after-prototype-change.test.vitest
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const base = path.join(TEST_DIRS.API_TEST, "..", "api_test_instance_method_swap", "api");

/** The fixture's classes and operations in plain JavaScript. */
function twin() {
	const original = function v() {
		return "old";
	};
	class Thing {}
	Thing.prototype.v = original;
	return {
		make: () => new Thing(),
		swap: () => {
			Thing.prototype.v = function v() {
				return "new";
			};
		},
		swapDefine: () => {
			Object.defineProperty(Thing.prototype, "v", {
				value: function v() {
					return "new";
				},
				writable: true,
				configurable: true
			});
		},
		shadow: (inst) => {
			inst.v = function v() {
				return "own";
			};
		}
	};
}

const scenarios = [
	["assignment on the prototype", "swap"],
	["defineProperty on the prototype", "swapDefine"],
	["own property shadowing the method", "shadow"]
];

const variants = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const perms of [false, true]) variants.push({ mode, runtime, perms });

describe("instance method after the class changes (#1216)", () => {
	describe.each(variants)("$mode / $runtime / permissions $perms", ({ mode, runtime, perms }) => {
		let api;
		afterEach(async () => {
			api?.maker.restore();
			await api?.shutdown?.();
			api = undefined;
		});
		const load = async () => {
			api = await slothlet({
				base,
				mode,
				runtime,
				silent: true,
				...(perms ? { permissions: { mode: "on", policy: "allow" } } : {})
			});
			return api;
		};

		it.each(scenarios)("%s", async (_name, op) => {
			const plain = twin();
			const pa = plain.make();
			const pb = plain.make();
			const expected = [pa.v()];
			plain[op](op === "shadow" ? pa : undefined);
			expected.push(pa.v(), pb.v(), plain.make().v());

			await load();
			const a = api.maker.make();
			const b = api.maker.make();
			const got = [a.v()];
			api.maker[op](...(op === "shadow" ? [a] : []));
			got.push(a.v(), b.v(), api.maker.make().v());
			expect(got).toEqual(expected);

			// A leaf calling the method sees the same.
			const viaLeaf = api.caller.call(a);
			expect(viaLeaf).toBe(expected[1]);
		});

		it("keeps a.v the same function while nothing changed, and again after a change", async () => {
			await load();
			const a = api.maker.make();
			expect(a.v).toBe(a.v);
			const before = a.v;
			api.maker.swap();
			expect(a.v).not.toBe(before);
			expect(a.v).toBe(a.v);
			expect(a.v()).toBe("new");
		});
	});
});
