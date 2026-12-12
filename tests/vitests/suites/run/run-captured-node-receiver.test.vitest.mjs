/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-captured-node-receiver.test.vitest.mjs
 *	@Date: 2026-12-12T04:53:30+00:00 (1797051210)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T20:53:30-08:00 (1797051210)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object that inherits from a node module code captured before a run, or reads through `self` in it,
 * reads and writes as one inheriting from a plain object does (#1278), in the run's own state (#1271).
 * @description
 * A node module code captured before a run answers as the run's `self` does while its code runs in it. Both halves have
 * to hold at once for an object inheriting from that node: the run's members answer (what the run wrote, redefined or
 * fixed), and the object is the receiver a getter or setter runs with and a write lands on. Every expected value is
 * what the same code answers on a plain object with the node's members.
 * @module tests/vitests/suites/run/run-captured-node-receiver
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { report } from "../../../../api_tests/api_test_captured_node_receiver/lib/report.mjs";

const BASE = resolve("api_tests/api_test_captured_node_receiver/api");

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [false, true].map((permissions) => ({ mode, runtime, permissions })))
);
const NODES = ["fromKept", "fromSelf"];

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Define an accessor for `x` on an object, as the host does on the node.
 * @param {object} obj - The object.
 * @returns {object} The object.
 */
function defineHosted(obj) {
	return Object.defineProperty(obj, "hosted", {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	});
}

/**
 * Build the instance with its data loaded and the node captured.
 * @param {object} options - The mode, the runtime, and whether permissions are on.
 * @returns {Promise<object>} The api.
 */
async function build({ mode, runtime, permissions }) {
	const config = { base: BASE, mode, runtime, silent: true };
	if (permissions) config.permissions = { policy: "allow", rules: [] };
	const api = await slothlet(config);
	instances.push(api);
	expect(await api.data.obj.x).toBe(7);
	defineHosted(api.data.obj);
	await api.captured.keep();
	return api;
}

/**
 * The plain twin of the fixture's node.
 * @returns {object} A plain object with the node's members.
 */
function plainObj() {
	return defineHosted({
		x: 7,
		get gx() {
			return this.x;
		},
		set sx(value) {
			this.x = value;
		},
		get me() {
			return this;
		},
		get [Symbol.for("receiver.x")]() {
			return this.x;
		},
		set [Symbol.for("receiver.x")](value) {
			this.x = value;
		}
	});
}

/**
 * Give the run the code is in a tree of its own.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
const ownTree = (api) => api.slothlet.api.add("extra", resolve(BASE, "data"));

/**
 * What the instance's node holds that a run must leave alone.
 * @param {object} api - The api.
 * @returns {Array<*>} Its value, through the member and the getter, and whether it took the members the run defined.
 */
const instanceState = (api) => [api.data.obj.x, api.data.obj.gx, "late" in api.data.obj, "fixed" in api.data.obj];
const UNTOUCHED = [7, 7, false, false];

const ISOLATIONS = ["full", "partial"];

/**
 * Run code in a run of the given isolation.
 * @param {object} api - The api.
 * @param {string} isolation - `"full"` or `"partial"`.
 * @param {Function} fn - The code.
 * @returns {Promise<*>} What it returns.
 */
const inRun = (api, isolation, fn) => api.slothlet.context.scope({ context: {}, isolation, fn });

describe.each(matrix)("Run > an object inheriting from a captured node ($mode/$runtime, permissions $permissions)", (options) => {
	describe.each(NODES)("%s", (node) => {
		it("outside a run, reads and writes as on a plain object", async () => {
			const api = await build(options);
			expect(await api.captured[node](11)).toEqual(report(plainObj(), 11));
		});

		describe.each(ISOLATIONS)("%s isolation", (isolation) => {
			it("in a run, reads and writes with itself as the receiver", async () => {
				const api = await build(options);
				const inside = await inRun(api, isolation, () => api.captured[node](11));
				expect(inside).toEqual(report(plainObj(), 11));
				// Full isolation keeps the run's changes in the run; partial's reach the instance (not asserted here).
				if (isolation === "full") expect(instanceState(api)).toEqual(UNTOUCHED);
			});

			it("in a run with a tree of its own, reads and writes with itself as the receiver", async () => {
				const api = await build(options);
				const inside = await inRun(api, isolation, async () => {
					await ownTree(api);
					return api.captured[node](11);
				});
				expect(inside).toEqual(report(plainObj(), 11));
				if (isolation === "full") expect(instanceState(api)).toEqual(UNTOUCHED);
			});
		});
	});
});
