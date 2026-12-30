/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/self-assign-replay.test.vitest.mjs
 *	@Date: 2026-05-12T22:29:05-07:00 (1778650145)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:53:05-08:00 (1798581185)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview `self.X = …` runtime writes survive a reload, and only a restart drops them.
 *
 * A reload rebuilds the instance from disk and replays its add/remove
 * operation history, and keeps the writes made at runtime: a `self.X = …`
 * write performed by a function call (or external `.run()` code) is still
 * there afterwards. A restart is a clean slate from the original config, so
 * the write is gone after `api.slothlet.restart()`.
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "../../../../index.mjs";
import { self } from "@cldmv/slothlet/runtime";

describe("self.X = ... survives a reload, and a restart drops it", () => {
	let api;

	afterEach(async () => {
		await shutdownTestApi(api);
	});

	it("a runtime self.X = … primitive write is kept after api.slothlet.reload()", async () => {
		api = await slothlet({ base: "./api_tests/api_test", mode: "eager", scope: { isolation: "partial" } });

		await api.slothlet.context.run({}, () => {
			self.runtimeKey = "written-at-runtime";
		});
		// Visible immediately (partial-isolation `.run()` shares `self`).
		expect(api.runtimeKey).toBe("written-at-runtime");

		await api.slothlet.reload();

		// The reload keeps the runtime write.
		expect(api.runtimeKey).toBe("written-at-runtime");
	});

	it("a runtime self.X = … object write is kept after api.slothlet.reload()", async () => {
		api = await slothlet({ base: "./api_tests/api_test", mode: "eager", scope: { isolation: "partial" } });

		await api.slothlet.context.run({}, () => {
			self.runtimeObj = { count: 42 };
		});
		expect(api.runtimeObj?.count).toBe(42);

		await api.slothlet.reload();

		expect(api.runtimeObj).toEqual({ count: 42 });
	});

	it("multiple runtime self.X = … writes are all kept after a full reload", async () => {
		api = await slothlet({ base: "./api_tests/api_test", mode: "eager", scope: { isolation: "partial" } });

		await api.slothlet.context.run({}, () => {
			self.first = 1;
			self.second = 2;
			self.third = 3;
		});
		expect([api.first, api.second, api.third]).toEqual([1, 2, 3]);

		await api.slothlet.reload();

		expect([api.first, api.second, api.third]).toEqual([1, 2, 3]);
	});

	it("a runtime self.X = … write is gone after api.slothlet.restart()", async () => {
		api = await slothlet({ base: "./api_tests/api_test", mode: "eager", scope: { isolation: "partial" } });

		await api.slothlet.context.run({}, () => {
			self.runtimeKey = "written-at-runtime";
		});
		expect(api.runtimeKey).toBe("written-at-runtime");

		await api.slothlet.restart();

		expect(api.runtimeKey).toBeUndefined();
	});
});
