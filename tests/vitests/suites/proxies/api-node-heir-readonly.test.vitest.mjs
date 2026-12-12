/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-heir-readonly.test.vitest.mjs
 *	@Date: 2026-12-11T21:15:42-08:00 (1797052542)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:15:42-08:00 (1797052542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a node refuses to have written is refused through an object that inherits from the node too, as
 * on a plain object (#1278).
 * @description
 * Plain JS decides a write made through an inheriting object by the member it inherits: a read-only one takes none (a
 * TypeError in strict mode) and the object gets no member of its own, an accessor's setter runs on the object, and an
 * accessor without one refuses. The rows make the same writes through a node outside a run, in a partial run and in a
 * full run, reached through the host's `api`, module code's `self`, a node module code kept from before the run and the
 * run's view. Every expected value is what the same code answers on a plain object with the node's members.
 * @module tests/vitests/suites/proxies/api-node-heir-readonly
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeObj, report } from "../../../../api_tests/api_test_readonly_through_heir/lib/writes.mjs";

const BASE = resolve("api_tests/api_test_readonly_through_heir/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const expected = report(makeObj());

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the instance with its data loaded and the node kept by module code.
 * @param {object} options - The mode and the runtime.
 * @returns {Promise<object>} The api.
 */
async function build({ mode, runtime }) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	expect(await api.data.obj.x).toBe(7);
	await api.captured.keep();
	return api;
}

/**
 * Run `fn` in a run of its own, handing it the run's view.
 * @param {object} api - The api.
 * @param {"partial"|"full"} isolation - The run's isolation.
 * @param {function(object): *} fn - The code.
 * @returns {Promise<*>} What it answered.
 */
const inRun = (api, isolation, fn) => api.slothlet.context.scope({ context: {}, isolation, self: true, fn });

const ACCESS = {
	"module code's self": (api) => api.captured.fromSelf(),
	"a node kept from before": (api) => api.captured.fromKept()
};

describe.each(matrix)("Proxies > a write a node refuses, made through an object inheriting from it ($mode/$runtime)", (options) => {
	it("plain JS refuses the read-only members and runs the setter on the inheriting object", () => {
		expect(expected.readOnly).toEqual(["TypeError", undefined, 1, false, 7, 7]);
		expect(expected.late).toEqual(["taken", undefined, 7, true, 2, 7]);
	});

	it("outside a run, through the host's api", async () => {
		const api = await build(options);
		expect(report(api.data.obj)).toEqual(expected);
	});

	it.each(Object.keys(ACCESS))("outside a run, through %s", async (access) => {
		const api = await build(options);
		expect(await ACCESS[access](api)).toEqual(expected);
	});

	it.each(Object.keys(ACCESS))("in a partial run, through %s", async (access) => {
		const api = await build(options);
		expect(await inRun(api, "partial", () => ACCESS[access](api))).toEqual(expected);
	});

	it("in a full run, through the run's view", async () => {
		const api = await build(options);
		expect(await inRun(api, "full", (view) => report(view.data.obj))).toEqual(expected);
		expect(["ro" in api.data.obj, api.data.obj.x]).toEqual([false, 7]);
	});

	it.each(Object.keys(ACCESS))("in a full run, through %s", async (access) => {
		const api = await build(options);
		expect(await inRun(api, "full", () => ACCESS[access](api))).toEqual(expected);
		expect(["ro" in api.data.obj, api.data.obj.x]).toEqual([false, 7]);
	});
});
