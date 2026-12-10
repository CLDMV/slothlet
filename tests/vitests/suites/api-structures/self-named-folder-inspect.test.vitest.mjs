/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/self-named-folder-inspect.test.vitest.mjs
 *	@Date: 2026-12-09T17:45:05-08:00 (1796867105)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T23:32:37-08:00 (1796887957)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-named folder that is its own member is inspected as circular, not to the stack (#1275).
 * @description
 * `ns/e/e.mjs` exports `helper` and `default helper`, and the folder composes the file as itself, so the folder
 * reads as its own member; `ns/e/other.mjs` stands beside it. `util.inspect(api, { depth: null })` — with and
 * without colors — returns, shows the cycle, and stays small: the render used to restart `util.inspect` per node,
 * whose seen-set never carries, and a node that is its own member recursed one per level until the stack ran out.
 * @module tests/vitests/suites/api-structures/self-named-folder-inspect
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import util from "node:util";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_self_named_folder_inspect");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Loads every member of a node, so a render reads loaded members in lazy mode as eager's does.
 * @param {object} node - The node to settle.
 * @returns {Promise<void>} Settled when every member has loaded.
 */
async function settled(node) {
	for (const key of Object.keys(node)) await node[key];
}

describe.each(matrix)("a self-named folder that is its own member — $mode, $runtime", ({ mode, runtime }) => {
	it("util.inspect returns and shows the cycle at unlimited depth, with and without colors", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		// A lazy folder lists its members before the api is inspected: the listing is what hands the render the member.
		if (mode === "lazy") {
			expect(Object.keys(api.ns)).toContain("e");
			await api.ns.e;
		}
		const plain = util.inspect(api, { depth: null });
		const colored = util.inspect(api, { depth: null, colors: true });
		expect(plain).toContain("[Circular");
		expect(colored).toContain("[Circular");
		// A render that never finds the cycle runs to the stack instead; bounded output fails fast when it does.
		expect(plain.length).toBeLessThan(50000);
		expect(colored.length).toBeLessThan(50000);
	});

	it("prints the self-named cycle with the markers plain JS prints", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		const plain = util.inspect(api, { depth: null });
		expect(plain).toContain("<ref *1> [Function: helper]");
		expect(plain).toContain("helper: [Circular *1]");
	});

	it("prints a member aliased twice in full, as plain JS prints a repeated node", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		// Two members holding the same node are two renders of it: neither is an ancestor of the other, so neither
		// reads as a cycle, however many times the render has walked the node already (#1275).
		api.alias1 = api.ns;
		api.alias2 = api.ns;
		const plain = util.inspect(api, { depth: null, sorted: true });
		expect(plain).toMatch(/alias1: \{\s+data: \{ deep: \{ list: \[ 1, 2, 3 \] \} \},\s*e: <ref \*\d+> \[Function: helper\]/);
		expect(plain).toMatch(/alias2: \{\s+data: \{ deep: \{ list: \[ 1, 2, 3 \] \} \},\s*e: <ref \*\d+> \[Function: helper\]/);
		expect(plain).not.toContain("alias1: [Circular");
		expect(plain).not.toContain("alias2: [Circular");
	});

	it("renders depth and line breaking as the same shape in plain JS does", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		function helper() {
			return 1;
		}
		function other() {
			return "other";
		}
		helper.helper = helper;
		helper.other = other;
		// The twin carries what the fixture's members render: the folder's cycle and its data member. Every depth
		// and breaking option must render the node exactly as it renders the twin (#1275).
		const twin = { e: helper, data: { deep: { list: [1, 2, 3] } } };
		for (const options of [
			{ depth: 0, sorted: true },
			{ depth: 5, sorted: true },
			{ depth: null, sorted: true },
			{ depth: null, sorted: true, breakLength: 40, compact: 3 }
		]) {
			expect(util.inspect(api.ns, options)).toBe(util.inspect(twin, options));
		}
		// At depth 0 the data member collapses to [Object], as the twin's does.
		expect(util.inspect(api.ns, { depth: 0, sorted: true })).toContain("data: [Object]");
	});

	it("a user inspect hook that inspects a sibling prints the sibling in full", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		// The hook's own `util.inspect` is a render of its own: the sibling was walked already in the outer render,
		// and prints in full here all the same, as its traversal has seen nothing yet (#1275). A function value is
		// adopted as its impl as it is, so the hook it carries is the one Node meets.
		const hooked = () => 1;
		hooked[util.inspect.custom] = () => `hooked ${util.inspect(api.ns.e, { depth: null })}`;
		api.hooked = hooked;
		const plain = util.inspect(api, { depth: null });
		expect(plain).toContain("hooked <ref *1> [Function: helper]");
		expect(plain).toContain("helper: [Circular *1]");
	});

	it("a member written between two asks shows on the second, as the twin's does", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		const { twin } = plainTwin();
		util.inspect(api.ns, { depth: null, sorted: true });
		api.ns.added = 1;
		twin.added = 1;
		// What the first ask read cannot stand for the second: the members are read again per ask, so a member
		// written in between shows, as it does on the plain object (#1275).
		expect(util.inspect(api.ns, { depth: null, sorted: true })).toBe(util.inspect(twin, { depth: null, sorted: true }));
	});

	it("a member deleted between two asks is gone on the second, as the twin's is", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		const { twin } = plainTwin();
		api.ns.extra = 1;
		twin.extra = 1;
		util.inspect(api.ns, { depth: null, sorted: true });
		delete api.ns.extra;
		delete twin.extra;
		expect(util.inspect(api.ns, { depth: null, sorted: true })).toBe(util.inspect(twin, { depth: null, sorted: true }));
	});

	it("a member written on a function node between two asks shows on the second, as the twin's does", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await settled(api.ns);
		const { helper } = plainTwin();
		util.inspect(api.ns.e, { depth: null, sorted: true });
		api.ns.e.added = "Q";
		helper.added = "Q";
		expect(util.inspect(api.ns.e, { depth: null, sorted: true })).toBe(util.inspect(helper, { depth: null, sorted: true }));
	});
});

/**
 * Builds the plain functions the fixture's members render as, and a twin folder holding them: `helper` holds
 * itself and `other`, and the twin carries what `ns` carries. Rows compare a node's render against the twin's.
 * @returns {{helper: Function, other: Function, twin: object}} The plain twin's members.
 */
function plainTwin() {
	function helper() {
		return 1;
	}
	function other() {
		return "other";
	}
	helper.helper = helper;
	helper.other = other;
	return { helper, other, twin: { e: helper, data: { deep: { list: [1, 2, 3] } } } };
}

describe.each(matrix)("a function node whose members name a function's own keys — $mode, $runtime", ({ mode, runtime }) => {
	it("composes the label and members as base did, with the function's own label", async () => {
		api = await slothlet({
			base: resolve("api_tests/smart_flatten/api_smart_flatten_function_default_layer"),
			mode,
			runtime,
			silent: true
		});
		await api.mark;
		// A member named prototype cannot go onto the function's form: there the label and members are composed
		// as base did, and the label stays `mark`, not a member's value (#1275).
		expect(util.inspect(api.mark, { depth: null })).toBe("[Function: mark] { length: 9, name: 'mark.name', prototype: 'mark.prototype' }");
	});

	it("composes them as base did when only the label's own name is taken", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_function_name_member"), mode, runtime, silent: true });
		await api.onlyname;
		// A member named `name` shows as a member, and the label stays the function's own name (#1275).
		expect(util.inspect(api.onlyname, { depth: null })).toBe("[Function: onlyname] { name: 'renamed' }");
	});
});

describe.each(matrix)("a cycle through a function api root — $mode, $runtime", ({ mode, runtime }) => {
	it("renders a sync root bounded, with the circular marker", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_root_self_member"), mode, runtime, silent: true });
		api.af = {};
		api.af.back = api;
		// The root used to be composed per render without a cycle marker: a root that a member holds again ran
		// until the stack gave out (#1275).
		const plain = util.inspect(api, { depth: null });
		expect(plain).toContain("[Circular *1]");
		expect(plain.length).toBeLessThan(50000);
	});

	it("renders an async root bounded, with the circular marker", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_root_async_self_member"), mode, runtime, silent: true });
		api.af = {};
		api.af.back = api;
		const plain = util.inspect(api, { depth: null });
		expect(plain).toContain("[Circular *1]");
		expect(plain.length).toBeLessThan(50000);
	});
});
