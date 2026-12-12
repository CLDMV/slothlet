/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-callable-members-plain-js.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:46:05-08:00 (1797043565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A callable node with members of its own prints to `util.inspect` the way the same function with the
 * same members prints in plain JS (#1286): the caller's depth and line width carry into the members' render, instead
 * of the members' being rendered once more beside the label as a fresh object.
 *
 * @description
 * An async or generator function node used to show its members composed beside its label —
 * `inspect(members, options)` — where the members' render re-entered with the caller's depth budget spent from zero
 * and no line-width context, so a render that plain JS breaks across lines stayed on one. The members now stand on a
 * form of the function's own kind, which the engine renders exactly as it renders the plain function, and every row
 * here reads the api node against the plain function (and the plain-object twin) of the same members.
 *
 * @module tests/vitests/suites/unified-wrapper/inspect-callable-members-plain-js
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
 * The plain-JS reference: a function of each kind carrying the same members the fixture's leaves carry, and the
 * plain-object twin holding the same function and values (#1286's table). Built per call so no render's cache can
 * reach across rows.
 * @returns {{af: Function, genf: Function, sf: Function}} The plain functions.
 */
function plainRefs() {
	const carry = (fn) => {
		fn.extra = { a: 1 };
		fn.conf = { b: 2 };
		fn.d = { e: [1, 2, 3] };
		return fn;
	};
	return {
		af: carry(async function af() {}),
		genf: carry(function* genf() {}),
		sf: carry(function sf() {})
	};
}

describe.each(matrix)("a callable node's members print as plain JS prints them — $mode, $runtime", ({ mode, runtime }) => {
	it("an async function node renders at every depth as the same function does in plain JS", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
		const { af } = plainRefs();
		await api.af;
		// Depth 0 truncates, 1 expands one level, 2 expands all: each exactly as plain JS renders the function.
		expect(util.inspect(api.af, { depth: 0 })).toBe(util.inspect(af, { depth: 0 }));
		expect(util.inspect(api.af, { depth: 1 })).toBe(util.inspect(af, { depth: 1 }));
		// The row the issue shows: the members carry the caller's depth — the render breaks where plain JS breaks
		// the function's props block, instead of staying on one line beside the label.
		expect(util.inspect(api.af, { depth: 2 })).toBe(util.inspect(af, { depth: 2 }));
		expect(util.inspect(api.af, { depth: 2 })).toBe(
			"[AsyncFunction: af] {\n  extra: { a: 1 },\n  conf: { b: 2 },\n  d: { e: [ 1, 2, 3 ] }\n}"
		);
	});

	it("a generator function node renders at every depth as the same generator does in plain JS", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
		const { genf } = plainRefs();
		await api.genf;
		expect(util.inspect(api.genf, { depth: 0 })).toBe(util.inspect(genf, { depth: 0 }));
		expect(util.inspect(api.genf, { depth: 1 })).toBe(util.inspect(genf, { depth: 1 }));
		expect(util.inspect(api.genf, { depth: 2 })).toBe(util.inspect(genf, { depth: 2 }));
		expect(util.inspect(api.genf, { depth: 2 })).toBe(
			"[GeneratorFunction: genf] {\n  extra: { a: 1 },\n  conf: { b: 2 },\n  d: { e: [ 1, 2, 3 ] }\n}"
		);
	});

	it("a sync function node renders at every depth as the same function does in plain JS", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
		const { sf } = plainRefs();
		await api.sf;
		expect(util.inspect(api.sf, { depth: 0 })).toBe(util.inspect(sf, { depth: 0 }));
		expect(util.inspect(api.sf, { depth: 1 })).toBe(util.inspect(sf, { depth: 1 }));
		expect(util.inspect(api.sf, { depth: 2 })).toBe(util.inspect(sf, { depth: 2 }));
	});

	it("the caller's line width carries into the members' render", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
		const { af, genf } = plainRefs();
		await api.af;
		await api.genf;
		expect(util.inspect(api.af, { breakLength: 40 })).toBe(util.inspect(af, { breakLength: 40 }));
		expect(util.inspect(api.genf, { breakLength: 40 })).toBe(util.inspect(genf, { breakLength: 40 }));
	});

	it("nested in an object, the node prints as the plain-object twin's member does", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_inspect_callable_members"), mode, runtime, silent: true });
		const { af, genf } = plainRefs();
		await api.af;
		await api.genf;
		// The issue's twin rows: the api node inside an object at depth 2 prints as the same object holding the
		// plain function does — the function's props block broken, the array truncated where plain JS truncates it.
		expect(util.inspect({ af: api.af }, { depth: 2 })).toBe(util.inspect({ af }, { depth: 2 }));
		expect(util.inspect({ genf: api.genf }, { depth: 2 })).toBe(util.inspect({ genf }, { depth: 2 }));
		// And at depth 0 the twin shows the bare label, so the api node does too.
		expect(util.inspect({ af: api.af }, { depth: 0 })).toBe(util.inspect({ af }, { depth: 0 }));
	});
});

/**
 * The plain-JS reference for a function api root: a function of the root's kind, named as it is, carrying the root's
 * listed members as its own. The members are the very values the root holds, so only the root's own render is compared.
 * @param {object} root - The api root.
 * @param {boolean} isAsync - Whether the root's function is async.
 * @returns {Function} The plain function.
 */
function plainRoot(root, isAsync) {
	const fn = isAsync ? async function root() {} : function root() {};
	for (const key of Object.keys(root)) fn[key] = root[key];
	return fn;
}

const ROOT_OPTIONS = [{}, { depth: 0 }, { depth: 1 }, { breakLength: 40 }, { compact: false }, { showHidden: true }, { colors: true }];

describe.each(matrix)("a function api root prints as the same function does in plain JS — $mode, $runtime", ({ mode, runtime }) => {
	it.each([
		["fnroot", false],
		["asyncroot", true]
	])("the %s root renders on its own and nested as its plain twin does", async (fixture, isAsync) => {
		api = await slothlet({ base: resolve("api_tests/api_test_api_root_integrity", fixture), mode, runtime, silent: true });
		for (const member of ["data", "pnum", "tool"]) await api[member];
		const twin = plainRoot(api, isAsync);
		for (const options of ROOT_OPTIONS) {
			expect(util.inspect(api, options)).toBe(util.inspect(twin, options));
			// Nested one level down, the caller's depth carries into the root's members as it does into the twin's.
			expect(util.inspect({ root: api }, options)).toBe(util.inspect({ root: twin }, options));
		}
	});
});
