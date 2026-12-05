/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/stand-in-call-ordering.test.vitest.mjs
 *	@Date: 2026-12-05T04:24:40-08:00 (1796473480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T05:43:54-08:00 (1796478234)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview How calls made through stand-ins of unloaded lazy nodes order against each other (#1132): a call that
 * waits on a call made after it, a call that runs a reload, calls across two runs, a call that rejects, and a shutdown
 * with calls still queued.
 *
 * Fixture: `api_tests/api_test_standin_call_order`, whose `alpha` module holds (`hold`), throws (`boom`) and reloads
 * (`reload`), and whose `beta` and `other` modules answer `ping`. The cases leave the modules unloaded, as a call
 * through the api then loads them.
 * @module tests/vitests/suites/lifecycle/stand-in-call-ordering
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_standin_call_order", "api");

const lazyConfigs = ["async", "live"].flatMap((runtime) =>
	["full", "partial"].map((isolation) => ({ runtime, isolation, name: `${runtime} / ${isolation}` }))
);

describe.each(lazyConfigs)("calls through stand-ins order as they were made > $name", ({ runtime, isolation }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture with its modules left unloaded, so a call through the api queues.
	 * @returns {Promise<object>} The api.
	 */
	async function loadUnwarmed() {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, scope: { isolation } });
		return api;
	}

	it("a call that waits on a second call made after it, from a separate flow, does not deadlock", async () => {
		await loadUnwarmed();
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		const first = api.alpha.hold(gate);
		const second = api.beta.ping();
		await expect(second).resolves.toBe("pong");
		release("pong");
		await expect(first).resolves.toBe("pong");
	});

	it("a call that runs a reload of another path itself settles", async () => {
		await loadUnwarmed();
		await api.alpha.reload("other");
		await expect(api.other.ping()).resolves.toBe("pong");
	});

	it("a call in one run does not hold a second run's call past the first one's start", async () => {
		await loadUnwarmed();
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		const slow = api.slothlet.context.run({}, async () => api.alpha.hold(gate));
		const quick = api.slothlet.context.run({}, async () => api.beta.ping());
		const started = Date.now();
		await expect(quick).resolves.toBe("pong");
		const waited = Date.now() - started;
		release("done");
		await expect(slow).resolves.toBe("done");
		// The first call holds 1500 ms past its start; the second run's call must not wait for it to finish.
		expect(waited).toBeLessThan(1000);
	});

	it("a call that rejects settles its own caller, and calls made after it still apply", async () => {
		await loadUnwarmed();
		const failing = api.alpha.boom();
		const following = api.beta.ping();
		await expect(failing).rejects.toThrow("boom");
		await expect(following).resolves.toBe("pong");
	});

	it("a shutdown with calls still queued settles the queued calls", async () => {
		await loadUnwarmed();
		const queued = api.alpha.hold(new Promise(() => {}));
		await api.slothlet.shutdown();
		// A queued call rejects with INSTANCE_SHUT_DOWN: nothing hangs, and the instance it was made on is gone.
		await expect(queued).rejects.toThrow();
	});

	it("a change queued behind a call that never resolves still lands", async () => {
		await loadUnwarmed();
		// A call whose chain-end waits on a promise nothing resolves: it never settles. A change made after it queues
		// behind it and still lands, as the plain object's own order gives: the write happens once the call has run its
		// synchronous part, not once its promise settles (#1132). The hung call's own promise the shutdown then rejects
		// (the instance it was made on is going away), which the test reads so nothing is left unhandled.
		const hung = api.alpha.hold(new Promise(() => {}));
		api.data.cfg = 5;
		await api.slothlet.api.reload("other");
		await api.data.ready();
		expect(api.data.cfg).toBe(5);
		await api.slothlet.shutdown();
		await expect(hung).rejects.toThrow();
	});
});
