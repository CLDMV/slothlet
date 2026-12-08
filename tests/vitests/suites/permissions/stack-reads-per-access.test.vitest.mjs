/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/stack-reads-per-access.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T12:15:18-08:00 (1796760918)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One stack read per access while a call is suspended (#768, #1017), and the caller it
 * answers unchanged.
 *
 * @description
 * While a module call is suspended, every host api call resolves who is calling from the stack, and
 * before the single-read fix each resolution captured the stack again — twice, once at each of its
 * budgets — on top of the definer read. The reads are counted by slothlet's own count of the stacks
 * it reads (`stackReadCount`).
 *
 * The count test pins the reduced count and fails against the pre-fix counts (eager, live: 4/7/10 at
 * host pad depths 0/30/60). Lazy pins that a suspended call adds no reads over the resting count: its
 * waiting proxy captures the caller when the call is made, so the resolution never reads the stack
 * per access. The caller tests are green-born: they pin that the reused read answers the same caller
 * as separate reads did, across eager and lazy, async and live, fast and precise attribution. The text
 * branch's capture shape is pinned in `stack-reads-text-branch.test.vitest.mjs`, where the formatter
 * hook is stubbed to false so the capture takes the shape a text engine takes.
 *
 * Fixture: `api_tests/api_test_stack_read_once` (`math`, `waiter`).
 *
 * @module tests/vitests/suites/permissions/stack-reads-per-access
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { stackReadCount } from "#helpers/stack-read";
import { getBrowserMatrixConfigs, getManifest, makeBrowserConfig } from "../../setup/vitest-helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_stack_read_once");

/**
 * The Node matrix the caller is pinned across: loading mode, runtime, and caller attribution.
 * @type {Array<{name: string, config: object}>}
 */
const NODE_MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["fast", "precise"].map((attribution) => ({
			name: `${mode} / ${runtime} / ${attribution}`,
			config: { mode, runtime, permissions: { policy: "allow", caller: { attribution } } }
		}))
	)
);

const PLATFORMS = [
	...NODE_MATRIX.map(({ name, config }) => ({ name: `node > ${name}`, config, browser: false })),
	...getBrowserMatrixConfigs().map(({ name, config }) => ({ name: `browser > ${name}`, config, browser: true }))
];

let MANIFEST;

beforeAll(async () => {
	MANIFEST = await getManifest(ROOT);
});

/**
 * Wrap `fn` in `depth` nested host frames, so the stack the reads walk is that much deeper.
 * @param {number} depth - Frames to nest.
 * @param {Function} fn - What to run at the bottom.
 * @returns {*} What `fn` returned.
 */
const pad = (depth, fn) => (depth > 0 ? pad(depth - 1, fn) : fn());

/**
 * Count the stack reads one host call makes, after warming the path (the first calls load and pin).
 * @param {object} api - The instance.
 * @param {number} depth - Host pad depth around the counted call.
 * @param {number} [warmup=20] - Calls to run uncounted first.
 * @returns {number} The reads the last call made.
 */
function readsPerCall(api, depth, warmup = 20) {
	let reads = 0;
	pad(depth, () => {
		for (let i = 0; i < warmup; i++) api.math.add(1, 2);
		const before = stackReadCount();
		api.math.add(1, 2);
		reads = stackReadCount() - before;
	});
	return reads;
}

describe.each(PLATFORMS)("Stack reads per access (#768, #1017) > $name", ({ config, browser }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture instance with the permission config given.
	 * @param {object} [permissions] - The permission config.
	 * @returns {Promise<object>} The api.
	 */
	async function boot(permissions) {
		const base = browser ? makeBrowserConfig(config, ROOT, MANIFEST) : { ...config, base: ROOT };
		api = await slothlet({ ...base, silent: true, permissions: permissions ?? config.permissions });
		return api;
	}

	it("a host call with a call suspended reads the stack once per access, not once per consumer", () => {
		// The counts are pinned on Node, where the capture path runs (the live runtime resolves from the stack).
		if (browser || config.runtime !== "live") return;
		return (async () => {
			await boot({ policy: "allow", caller: { attribution: "fast" } });
			// No call suspended: nothing is resolved from the stack, and only the definer read runs.
			const resting = [0, 30, 60].map((depth) => readsPerCall(api, depth));
			// A call suspended: eager resolves each access from one capture — the walk reads its one
			// capture at both of its budgets, and the definer read takes the identity the gate just
			// resolved instead of reading the stack again (4/7/10 reads before, at depths 0/30/60).
			// Lazy captured the caller when the call was made, so a suspended call adds no reads over
			// the resting count, whatever that count is here.
			const pending = api.waiter.wait();
			if (config.mode === "lazy") {
				expect(readsPerCall(api, 0)).toBe(resting[0]);
				expect(readsPerCall(api, 30)).toBe(resting[1]);
				expect(readsPerCall(api, 60)).toBe(resting[2]);
			} else {
				expect(resting).toEqual([1, 1, 1]);
				// The reads one access makes, at host pad depths 0/30/60. The walk reads its one capture at both of
				// its budgets; a structured trace it read to its end that settles nothing has said all the stack
				// says, so it is not read again — the walk's re-read to the stack's end (#690) is a text-path
				// concern, where an engine may stop its own capture short of the budget without reporting it. What
				// is left moves with where the budget lines fall on the absolute stack: the runner's own frames sit
				// above the pad, so where the counts step up differs from a bare script's (3/3/5 at the same pads
				// there).
				expect([0, 30, 60].map((depth) => readsPerCall(api, depth))).toEqual([3, 4, 5]);
			}
			api.waiter.release();
			await pending;
		})();
	});

	it("the host's caller is still the host while a call is suspended, at every depth", async () => {
		await boot();
		const pending = api.waiter.wait();
		try {
			expect(await api.slothlet.metadata.caller()).toBe(null);
			expect(await pad(30, () => api.slothlet.metadata.caller())).toBe(null);
			expect(await pad(60, () => api.slothlet.metadata.caller())).toBe(null);
		} finally {
			api.waiter.release();
			await pending;
		}
	});

	it("a call that resumes reads and calls as itself after the host worked meanwhile", async () => {
		await boot();
		const pending = api.waiter.resumeProbe();
		// The host works while the call is suspended; the answers it gets are the host's.
		expect(await api.math.add(1, 2)).toBe(3);
		expect(await pad(30, () => api.math.add(4, 5))).toBe(9);
		api.waiter.release();
		// The resumed call is its own module: no caller above it, and the other leaf answers.
		expect(await pending).toEqual({ caller: null, add: 5 });
	});

	it("a host call while a call is suspended is judged by the caller the shared read resolves", async () => {
		await boot({
			policy: "allow",
			rules: [{ caller: "waiter.**", target: "math.**", effect: "deny" }]
		});
		const pending = api.waiter.resumeProbe();
		// The suspended call is the waiter's, and its rule denies it the leaf — the host's call is still
		// allowed, at every depth: the read did not attribute the suspended call to the host's access.
		expect(await api.math.add(1, 2)).toBe(3);
		expect(await pad(30, () => api.math.add(4, 5))).toBe(9);
		expect(await pad(60, () => api.math.add(6, 7))).toBe(13);
		api.waiter.release();
		// The resumed call is its own module, which the rule denies.
		await expect(pending).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});
});
