/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-preload-namespace-call.test.vitest.mjs
 *	@Date: 2026-12-11T00:21:31-08:00 (1796977291)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T17:58:00-08:00 (1797040680)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call or a construction of a non-callable folder through a reference taken before its load answers
 * what eager answers (#1303).
 * @description
 * A plain namespace folder is not callable. A reference to it taken before a lazy folder loads keeps the stand-in's
 * function form (`typeof` reads "function"), since a proxy's target cannot change. Once the folder has loaded, lazy
 * answers what eager answers: a call or a construction through that reference throws the engine's `TypeError`, with no
 * code, named for the folder's path as eager's `api.ns()` / `new api.ns()` is. On `next` the call escaped as the
 * language's raw `Function.prototype.apply was called on #<Object>` instead.
 *
 * The expected answers come from a plain-JS twin of the tree. The engine names a TypeError after the expression at
 * the call site; a forwarding trap cannot see it, so the lazy reference is named for the node's path from the root
 * (`api.ns`), the name eager's own `api.ns()` gets.
 * @module tests/vitests/suites/lazy/lazy-preload-namespace-call
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

let ROOT;
let BASE;

beforeAll(() => {
	ROOT = makeTestTmpDirSync("lazy-preload-namespace-call");
	BASE = path.join(ROOT, "api");
	mkdirSync(path.join(BASE, "ns", "deep"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "util.mjs"), "export function util() {\n\treturn 'util';\n}\n");
	writeFileSync(
		path.join(BASE, "ns", "deep", "x.mjs"),
		"export function x() {\n\treturn 'x';\n}\nexport function y() {\n\treturn 'y';\n}\n"
	);
	mkdirSync(path.join(BASE, "box"), { recursive: true });
	writeFileSync(path.join(BASE, "box", "data.mjs"), "export const cfg = { a: 1 };\nexport function other() {\n\treturn 1;\n}\n");
	writeFileSync(path.join(BASE, "box", "more.mjs"), "export function more() {\n\treturn 1;\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the instance and remember it for the teardown.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The api.
 */
async function build(mode, runtime) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	return api;
}

/**
 * What an operation throws.
 * @param {Function} operation - The operation.
 * @returns {*} The thrown value, or a marker when nothing is thrown.
 */
function thrown(operation) {
	try {
		operation();
	} catch (error) {
		return error;
	}
	return "nothing thrown";
}

/**
 * The plain-JS twin of the tree, as eager builds it: folders are objects.
 * @returns {object} The twin's root.
 */
function twin() {
	return { ns: { util() {}, deep: { x() {}, y() {} } }, box: { data: { cfg: { a: 1 }, other() {} }, more() {} } };
}

/**
 * Assert an error is the engine's TypeError, with no code, and the twin's message.
 * @param {*} error - What the operation threw.
 * @param {*} expected - What the twin's operation threw.
 * @returns {void}
 */
function expectEngineTypeError(error, expected) {
	expect(expected).toBeInstanceOf(TypeError);
	expect(error).toBeInstanceOf(TypeError);
	expect(error.code).toBeUndefined();
	expect(error.message).toBe(expected.message);
}

describe("Lazy > a call or a construction of a non-callable folder answers what eager answers (#1303)", () => {
	it.each(matrix)("the folder read from the root answers the twin's TypeError ($mode, $runtime)", async ({ mode, runtime }) => {
		let expectedCall, expectedConstruct;
		{
			// The twin is named as the api is, so the engine names its errors as it names eager's.
			const api = twin();
			expectedCall = thrown(() => api.ns());
			expectedConstruct = thrown(() => new api.ns());
		}
		const api = await build(mode, runtime);
		await api.ns.util;
		expect(typeof api.ns).toBe("object");
		expectEngineTypeError(
			thrown(() => api.ns()),
			expectedCall
		);
		expectEngineTypeError(
			thrown(() => new api.ns()),
			expectedConstruct
		);
	});

	it.each(matrix)(
		"a reference taken before the folder loads answers the TypeError eager's folder answers ($mode, $runtime)",
		async ({ mode, runtime }) => {
			let expectedCall, expectedConstruct;
			{
				// Eager's reference is the folder's object, which the engine names as the call site names it (`ref`); lazy's
				// reference is named for the folder's path from the root, the name eager's `api.ns()` gets.
				const api = twin();
				const ref = api.ns;
				expectedCall = mode === "eager" ? thrown(() => ref()) : thrown(() => api.ns());
				expectedConstruct = mode === "eager" ? thrown(() => new ref()) : thrown(() => new api.ns());
			}
			const api = await build(mode, runtime);
			const ref = api.ns;
			await api.ns.util;
			expectEngineTypeError(
				thrown(() => ref()),
				expectedCall
			);
			expectEngineTypeError(
				thrown(() => new ref()),
				expectedConstruct
			);
		}
	);

	it.each(matrix)(
		"a reference to a nested folder taken before it loads is named for its path ($mode, $runtime)",
		async ({ mode, runtime }) => {
			let expectedCall, expectedConstruct;
			{
				const api = twin();
				const ref = api.ns.deep;
				expectedCall = mode === "eager" ? thrown(() => ref()) : thrown(() => api.ns.deep());
				expectedConstruct = mode === "eager" ? thrown(() => new ref()) : thrown(() => new api.ns.deep());
			}
			const api = await build(mode, runtime);
			await api.ns.util;
			const ref = api.ns.deep;
			await api.ns.deep.x;
			expectEngineTypeError(
				thrown(() => ref()),
				expectedCall
			);
			expectEngineTypeError(
				thrown(() => new ref()),
				expectedConstruct
			);
		}
	);

	it.each(matrix)(
		"a construction through a member reference held across a restart answers the twin's TypeError ($mode, $runtime)",
		async ({ mode, runtime }) => {
			let expectedConstruct;
			{
				const api = twin();
				const ref = api.box.data.cfg;
				expectedConstruct = mode === "eager" ? thrown(() => new ref()) : thrown(() => new api.box.data.cfg());
			}
			const api = await build(mode, runtime);
			const ref = api.box.data.cfg;
			await api.slothlet.restart();
			// The restarted tree has loaded the member the reference forwards to.
			await api.box.data;
			expectEngineTypeError(
				thrown(() => new ref()),
				expectedConstruct
			);
		}
	);
});
