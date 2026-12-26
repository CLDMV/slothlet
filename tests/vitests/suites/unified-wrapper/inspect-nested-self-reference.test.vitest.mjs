/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-nested-self-reference.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:46:59-08:00 (1796986019)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node or the api root reachable from itself only through a nested member prints once to
 * `util.inspect`, with the repeat marked where plain JS marks it (#1306).
 *
 * @description
 * A self-reference one level deep (`node.self = node`) was answered so the engine's own cycle detection marked the
 * repeat, but one two levels deep (`api.af.back === api`, no member of the node or root being the node or root
 * itself) short-circuited the printer into a separate render of the same tree: the whole node or root printed a
 * second time under the member that reaches it, where plain JS prints it once and marks the repeat `[Circular *1]`.
 * The printers now answer every re-ask with what the walking render already holds, so the engine marks the repeat
 * wherever it sits in the tree.
 *
 * @module tests/vitests/suites/unified-wrapper/inspect-nested-self-reference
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
 * How many times the text carries `marker` — a render that prints the tree once carries the node's label and the
 * repeat's marker exactly once each, where a second print carries both again.
 * @param {string} text - The render.
 * @param {string} marker - The text to count.
 * @returns {number} The count.
 */
const count = (text, marker) => text.split(marker).length - 1;

describe.each(matrix)("a self-reference through a nested member prints once — $mode, $runtime", ({ mode, runtime }) => {
	it("a node prints once, the repeat marked, as plain JS prints the same function", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_nested_self"), mode, runtime, silent: true });
		await api.af;
		api.af.holder = {};
		api.af.holder.back = api.af;
		const twin = async function af() {};
		twin.holder = {};
		twin.holder.back = twin;
		// Plain JS prints the function once and marks the repeat under the member that reaches it.
		expect(util.inspect(api.af, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		expect(util.inspect(api.af, { depth: null })).toBe("<ref *1> [AsyncFunction: af] { holder: { back: [Circular *1] } }");
	});

	it("a node with a direct self-member still prints once", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_nested_self"), mode, runtime, silent: true });
		await api.af;
		api.af.self = api.af;
		const twin = async function af() {};
		twin.self = twin;
		expect(util.inspect(api.af, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("the api root prints once, the repeat marked under the member that reaches it", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_nested_self"), mode, runtime, silent: true });
		await api.af;
		api.af.back = api;
		const plain = util.inspect(api, { depth: null });
		// The root's form opens the render, and it appears once: a second print carried the whole root again under
		// `af.back`, label and members, where plain JS prints it once and marks the repeat there.
		expect(plain.startsWith("<ref *1> [AsyncFunction: root] {")).toBe(true);
		expect(count(plain, "[AsyncFunction: root]")).toBe(1);
		expect(count(plain, "[Circular")).toBe(1);
		expect(plain).toContain("af: [AsyncFunction: af] { back: [Circular *1] }");
	});

	it("the api root with a direct self-member still prints once", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_nested_self"), mode, runtime, silent: true });
		api.me = api;
		const plain = util.inspect(api, { depth: null });
		expect(plain.startsWith("<ref *1> [AsyncFunction: root] {")).toBe(true);
		expect(count(plain, "[AsyncFunction: root]")).toBe(1);
		expect(count(plain, "[Circular")).toBe(1);
	});

	it("a member named as the function's own key keeps the composition bounded, the repeat marked, the label its own", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_nested_self"), mode, runtime, silent: true });
		await api.af;
		api.af.name = "renamed";
		api.af.holder = {};
		api.af.holder.back = api.af;
		const plain = util.inspect(api.af, { depth: null });
		// A member named `name` cannot go onto the form (#1275), so the label and members are composed — and the
		// member that reaches the node again is answered with what the composition is walking, so the repeat is
		// marked once and the second print the form fallback used to give (whose label the member renamed) is gone.
		expect(count(plain, "[Circular")).toBe(1);
		expect(plain).not.toContain("[AsyncFunction: renamed]");
		expect(plain).toContain("[AsyncFunction: af]");
	});
});
