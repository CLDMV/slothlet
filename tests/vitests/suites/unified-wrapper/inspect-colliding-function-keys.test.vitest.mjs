/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-colliding-function-keys.test.vitest.mjs
 *	@Date: 2026-12-11T22:54:26-08:00 (1797058466)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T23:09:04-08:00 (1797059344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function node whose member is named like one of a function's own keys prints as plain JS prints it (#1346).
 * @description
 * A member named `length` or `name` cannot go onto the form the render builds (#1275's collision table), so the label
 * and the members were composed as two renders: the members' render re-entered with the caller's depth spent from
 * zero, so nested in another value the members printed a level deeper than the caller allowed; and the separate render
 * carried a seen-set of its own, so a member cycling back to the value the render started at printed that value a
 * second time instead of the `[Circular *1]` mark plain JS gives. The members stand on the form the way plain JS
 * carries them — the clashing keys among them — so both go away. The cycle marking from #1275 stays: a node reached
 * again while it is being rendered is marked, never printed whole.
 *
 * Every row reads the api node against the same plain function with the same members, defined the same way.
 *
 * @module tests/vitests/suites/unified-wrapper/inspect-colliding-function-keys
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import util from "node:util";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
	await new Promise((r) => setTimeout(r, 30));
});

/**
 * The plain-JS reference: the fixture's plain function carrying the same members, the clashing keys defined the same
 * way (#1346). Built per call so no render's cache can reach across rows.
 * @returns {Function} The plain function.
 */
function plainCf() {
	const cf = function cf() {};
	cf.extra = { a: 1 };
	cf.conf = { b: 2 };
	cf.d = { e: [1, 2, 3] };
	Object.defineProperty(cf, "length", { value: 42, enumerable: true, configurable: true, writable: true });
	Object.defineProperty(cf, "name", { value: "renamed", enumerable: true, configurable: true, writable: true });
	return cf;
}

describe.each(matrix)(
	"a function node whose member is named like a function key prints as plain JS — $mode, $runtime",
	({ mode, runtime }) => {
		it("a colliding member's render carries the caller's depth", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
			await api.sf;
			Object.defineProperty(api.sf, "length", { value: 42, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(api.sf, "name", { value: "renamed", enumerable: true, configurable: true, writable: true });
			const cf = plainCf();
			// Nested in another value, the members' expansion stops where the caller's depth says (#1346): the render
			// is the plain function's, not a fresh one beside the label.
			expect(util.inspect({ f: api.sf }, { depth: 1 })).toBe(util.inspect({ f: cf }, { depth: 1 }));
			expect(util.inspect({ f: api.sf }, { depth: 2 })).toBe(util.inspect({ f: cf }, { depth: 2 }));
			// On its own, at a depth that truncates the members: the same text plain JS gives.
			expect(util.inspect(api.sf, { depth: 0 })).toBe(util.inspect(cf, { depth: 0 }));
			expect(util.inspect(api.sf, { depth: 1 })).toBe(util.inspect(cf, { depth: 1 }));
		});

		it("a cycle back to the root prints the root once, the repeat marked", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
			await api.sf;
			api.sf.name = "renamed";
			api.sf.back = api;
			const text = util.inspect(api, { depth: null, showHidden: true });
			// The node prints once; the member that reaches the value the render started at is marked where plain JS
			// marks it (#1275), where a second render printed the whole value again.
			expect((text.match(/\[Function: renamed\]/g) ?? []).length).toBe(1);
			expect(text).toContain("[Circular *1]");
			// The control: the same shape in plain JS prints the holder once and marks the way back.
			const holder = {};
			const fn = function renamed() {};
			fn.back = holder;
			holder.f = fn;
			const control = util.inspect(holder, { depth: null });
			expect((control.match(/\[Function: renamed\]/g) ?? []).length).toBe(1);
			expect(control).toContain("[Circular *1]");
		});
	}
);
