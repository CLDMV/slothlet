/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-preload-namespace-call.test.vitest.mjs
 *	@Date: 2026-12-11T00:21:31-08:00 (1796977291)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T00:49:46-08:00 (1796978986)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Calling a non-callable folder through a reference taken before its load answers the documented
 * not-callable error (#1303).
 * @description
 * A plain namespace folder is not callable. A reference to it taken before a lazy folder loads keeps the stand-in's
 * function form (`typeof` reads "function"), and the call must answer the documented `API_PATH_NOT_CALLABLE` error —
 * the same one the folder's own node answers for a call and a construction, and the one an in-flight lazy call is
 * documented to raise. On pristine `next` the call escapes as the language's raw `TypeError` from
 * `Function.prototype.apply` instead. The folder itself, read after it has loaded, is an object like eager's is, so a
 * call of it answers what eager answers.
 * @module tests/vitests/suites/lazy/lazy-preload-namespace-call
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "agents", "lane1-1303", "preload-namespace-call");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "util.mjs"), "export function util() {\n\treturn 'util';\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RUNTIMES = ["async", "live"];
const matrix = RUNTIMES.map((runtime) => ({ runtime }));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the lazy instance and remember it for the teardown.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The api.
 */
async function build(runtime) {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
	instances.push(api);
	return api;
}

describe("Lazy > calling a non-callable folder through a pre-load reference answers the documented error (#1303)", () => {
	it("a plain non-callable object answers the language's TypeError", () => {
		const plain = { util() {} };
		expect(() => plain()).toThrow(TypeError);
		// The api's answer for the same call through its own machinery is the documented not-callable error: the call
		// is refused with the path and what the node holds named, as an in-flight lazy call is.
	});

	it.each(matrix)(
		"a reference taken before the folder loads answers the documented not-callable error once it has loaded ($runtime)",
		async ({ runtime }) => {
			const api = await build(runtime);
			const ref = api.ns;
			// The reference keeps the stand-in's function form: a lazy node's proxy is callable-shaped until the load
			// decides, and the reference holds that form for its lifetime.
			expect(typeof ref).toBe("function");
			await api.ns.util;
			// The folder has loaded and is not callable: the call is the documented refusal, not the language's raw one.
			expect(() => ref()).toThrow(expect.objectContaining({ code: "API_PATH_NOT_CALLABLE" }));
			// The folder read after the load is an object like eager's is, so a call of it answers what eager answers.
			expect(typeof api.ns).toBe("object");
			expect(() => api.ns()).toThrow();
		}
	);
});
