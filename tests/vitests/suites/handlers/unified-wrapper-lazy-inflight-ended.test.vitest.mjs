/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/unified-wrapper-lazy-inflight-ended.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T06:36:11-08:00 (1796567771)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A wrapper whose materialization is in flight at its own apply once the instance has ended (#1160): the
 * wait settles with the framework's rejection instead of running the call in the context the teardown took.
 *
 * @description
 * Fixture `api_test_collisions/lazybase`: `sub/testFunc` stays a genuinely lazy leaf until touched, and reading it
 * starts its load. The leaf is left materialized and the instance shut down, and the wrapper's in-flight state is then
 * injected — no public path reaches it on next (#1160): every route to a leaf materializes it first, and a
 * materialized node's mode is eager, so the wrapper's own apply never waits. The state is set the way the wait block
 * reads it, the lazy mode and an in-flight materialization on the ended instance, and the call is made through the api
 * surface. The wait settles with the framework's own rejection (#1132) instead of the gone context's: a caller that
 * awaits it sees `INSTANCE_SHUT_DOWN`, and one that never takes the promise reports nothing once the shutdown has
 * resolved.
 *
 * @module tests/vitests/suites/handlers/unified-wrapper-lazy-inflight-ended
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const LAZYBASE = path.join(TEST_DIRS.API_TEST_COLLISIONS, "lazybase");

/**
 * Build a lazy instance, put `sub.testFunc`'s load behind it, and shut the instance down with the leaf materialized:
 * the wrapper the api surface serves from then on is the leaf's own.
 * @returns {Promise<{api: object, internal: object}>} The ended instance and the leaf wrapper's internals.
 */
async function endedLeafWrapper() {
	const api = await slothlet({ base: LAZYBASE, mode: "lazy", runtime: "async", silent: true });
	// The read starts the leaf's load; the wrapper the api surface serves names the leaf only once the load is done.
	for (let tries = 0; tries < 500 && resolveWrapper(api.sub.testFunc)?.____slothletInternal?.apiPath !== "sub.testFunc"; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 2));
	}
	const internal = resolveWrapper(api.sub.testFunc).____slothletInternal;
	await api.shutdown();
	return { api, internal };
}

/**
 * Put the in-flight state on the ended instance's leaf wrapper: the lazy mode and an in-flight materialization, as
 * the wait block reads them.
 * @param {object} internal - The leaf wrapper's internals.
 * @returns {void}
 */
function injectInFlight(internal) {
	internal.mode = "lazy";
	internal.state.inFlight = true;
}

describe("a wrapper whose materialization is in flight at its own apply after the instance ended", () => {
	it("the wait settles with INSTANCE_SHUT_DOWN instead of running the call in the gone context", async () => {
		const { api, internal } = await endedLeafWrapper();
		injectInFlight(internal);
		await expect(api.sub.testFunc()).rejects.toMatchObject({
			code: "INSTANCE_SHUT_DOWN",
			details: { operation: ["slothlet", "api", "call"] }
		});
	});

	it("a caller that never takes the wait reports nothing once the shutdown has resolved", async () => {
		const { api, internal } = await endedLeafWrapper();
		injectInFlight(internal);
		const rejections = [];
		const onRejection = (error) => rejections.push(error?.code ?? String(error));
		process.on("unhandledRejection", onRejection);
		try {
			api.sub.testFunc();
			await new Promise((resolve) => setTimeout(resolve, 30));
			expect(rejections).toHaveLength(0);
		} finally {
			process.off("unhandledRejection", onRejection);
		}
	});
});
