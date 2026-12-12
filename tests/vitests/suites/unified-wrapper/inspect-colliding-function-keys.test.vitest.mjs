/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-colliding-function-keys.test.vitest.mjs
 *	@Date: 2026-12-11T22:54:26-08:00 (1797058466)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:35:36-08:00 (1797071736)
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

		it("members that are objects, functions and the node itself print as plain JS prints them", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
			await api.sf;
			const helper = function helper() {};
			Object.defineProperty(api.sf, "length", { value: { a: 1 }, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(api.sf, "name", { value: helper, enumerable: true, configurable: true, writable: true });
			const cf = plainCf();
			Object.defineProperty(cf, "length", { value: { a: 1 }, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(cf, "name", { value: helper, enumerable: true, configurable: true, writable: true });
			// The member values are an object and a function: the label reads the member the way plain JS's label reads
			// its own name, and the members carry the caller's depth, nested or not (#1346).
			expect(util.inspect({ f: api.sf }, { depth: 0 })).toBe(util.inspect({ f: cf }, { depth: 0 }));
			expect(util.inspect({ f: api.sf }, { depth: 1 })).toBe(util.inspect({ f: cf }, { depth: 1 }));
			expect(util.inspect({ f: api.sf }, { depth: 2 })).toBe(util.inspect({ f: cf }, { depth: 2 }));
			expect(util.inspect(api.sf, { depth: 1 })).toBe(util.inspect(cf, { depth: 1 }));
			// The node itself as a member: the cycle is marked where plain JS marks it (#1275). The twin is the same cf —
			// it already carries the clashing members the node carries, so only `length` moves to the self-reference.
			Object.defineProperty(api.sf, "length", { value: api.sf, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(cf, "length", { value: cf, enumerable: true, configurable: true, writable: true });
			expect(util.inspect(api.sf, { depth: null })).toBe(util.inspect(cf, { depth: null }));
		});

		it("a node with a prototype member as well as a name composes as base did", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
			await api.sf;
			// `prototype` cannot ride the form — a function's own is non-configurable, so the member stands beside it
			// (#1275): with it among the members the label and members compose as base did, and the `name` member
			// stands among them instead of renaming the label (#1346). Plain JS cannot carry an enumerable `prototype`
			// on a function, so there is no twin and the row reads the composition as the issue fixed it.
			Object.defineProperty(api.sf, "prototype", { value: { p: 1 }, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(api.sf, "name", { value: "renamed", enumerable: true, configurable: true, writable: true });
			expect(util.inspect(api.sf, { depth: null })).toBe(
				"[Function: sf] {\n  name: 'renamed',\n  prototype: { p: 1 },\n  extra: { a: 1 },\n  conf: { b: 2 },\n  d: { e: [ 1, 2, 3 ] }\n}"
			);
		});
	}
);
