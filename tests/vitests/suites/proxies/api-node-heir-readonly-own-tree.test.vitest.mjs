/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-heir-readonly-own-tree.test.vitest.mjs
 *	@Date: 2026-12-12T01:00:00-08:00 (1797066000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:37:23-08:00 (1797082643)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write made through an object inheriting from a node, in a run with a tree of its own.
 * @description
 * The rows of `api-node-heir-readonly` again, in a run that mounts a module of its own first (`api.slothlet.api.add()`): the
 * node `self` answers and the one module code kept before the run both give an inheriting object the answers a plain object
 * with the node's members gives: a read-only member refused, a setter run on the object, a member the node does not hold
 * written on the object. Every expected value is what the same code answers on a plain object.
 * @module tests/vitests/suites/proxies/api-node-heir-readonly-own-tree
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

const OWN = resolve("api_tests/api_test_readonly_through_heir/api/data");

/**
 * Give the run a tree of its own.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
const ownTree = (api) => api.slothlet.api.add("extra", OWN);

const ACCESS = {
	"module code's self": (api) => api.captured.fromSelf(),
	"a node kept from before": (api) => api.captured.fromKept()
};

describe.each(matrix)(
	"Proxies > a write through an object inheriting from a node, in a run with a tree of its own ($mode/$runtime)",
	(options) => {
		describe.each(["partial", "full"])("%s isolation", (isolation) => {
			it.each(Object.keys(ACCESS))("through %s", async (access) => {
				const api = await build(options);
				const got = await inRun(api, isolation, async () => {
					await ownTree(api);
					return ACCESS[access](api);
				});
				expect(got).toEqual(expected);
				if (isolation === "full") expect(["ro" in api.data.obj, api.data.obj.x]).toEqual([false, 7]);
			});

			it("through the run's view", async () => {
				const api = await build(options);
				const got = await inRun(api, isolation, async (view) => {
					await ownTree(api);
					return report(view.data.obj);
				});
				expect(got).toEqual(expected);
				if (isolation === "full") expect(["ro" in api.data.obj, api.data.obj.x]).toEqual([false, 7]);
			});
		});
	}
);
