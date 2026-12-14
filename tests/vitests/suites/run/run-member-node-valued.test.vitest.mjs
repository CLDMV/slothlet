/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-member-node-valued.test.vitest.mjs
 *	@Date: 2026-12-12T14:38:21-08:00 (1797115101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:38:21-08:00 (1797115101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member that is itself a node keeps its identity, and what a run wrote below it, across a partial definition in a run.
 * @description
 * In a full run, `{ enumerable: false }` on a member holding an object leaves the member the same object it was, as on a plain object, and what the run wrote
 * below it reads as written. Serializing the run's view of such an object with `JSON.stringify` answers what the instance holds and
 * leaves out what the run wrote (#1367): that row is expected to fail until it is fixed.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`.
 * @module tests/vitests/suites/run/run-member-node-valued
 */

import { describe, it, expect, afterEach } from "vitest";
import { CONFIGS, load, openRun } from "../../setup/run-member-definitions.mjs";

describe.each(CONFIGS)("a member that is itself a node, in a run ($mode, $runtime)", (config) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	it("is the same object after a partial definition, and reads what the run wrote below it", async () => {
		const { api } = await load(config);
		opened.push(api);
		const plain = { inner: { y: 1 } };
		const plainBefore = plain.inner;
		plain.inner.y = 2;
		Object.defineProperty(plain, "inner", { enumerable: false });
		const { result } = await openRun(api, "plain", async (view) => {
			const before = view.data.obj.inner;
			view.data.obj.inner.y = 2;
			Object.defineProperty(view.data.obj, "inner", { enumerable: false });
			return { same: view.data.obj.inner === before, y: view.data.obj.inner.y };
		});
		expect(plainBefore === plain.inner).toBe(true);
		expect(result).toEqual({ same: true, y: plain.inner.y });
	});

	// The run's view of a node serializes the instance's object, so what the run wrote below it is left out (#1367).
	it.fails("serializes what the run wrote below it, as a plain object does (#1367)", async () => {
		const { api } = await load(config);
		opened.push(api);
		const plain = { inner: { y: 1 } };
		plain.inner.y = 2;
		const { result } = await openRun(api, "plain", async (view) => {
			view.data.obj.inner.y = 2;
			return JSON.stringify(view.data.obj.inner);
		});
		expect(result).toBe(JSON.stringify(plain.inner));
	});
});
