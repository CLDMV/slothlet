/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-past-window.test.vitest.mjs
 *	@Date: 2026-12-24T04:03:28-08:00 (1798113808)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T11:16:16-08:00 (1798139776)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Past the window only the running call's own code settles a read (#2051): the other module's
 * closure after an await (a), code compiled from a string (b), a host function and a package the call runs (c, d),
 * the host's own comparison beside a suspended call (e), a closure run by the load timer (f), and a job the other
 * module queued with a bound built-in (g). Each answers at two levels where the shallow rules have it and is
 * refused past the window; the queued job's shallow read with capture off answers, as a reference with no active
 * caller is not held to its reader there — next's own, and it stays.
 *
 * The rows run the config only where the answer can differ by it: the past-window refusal is the depth's, so one
 * attribution carries the rows whose answer is a refusal; the hand-off in row a makes both attributions
 * meaningful; the load's own flow is what row f reads, so both modes run there; and the runtime dim stays on
 * every row that walks at all.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-past-window
 */
import { describe, it, expect, vi } from "vitest";
import { isDeepStrictEqual } from "node:util";

// Every row here runs Node's own deep code to the stack's end, and CI runs about four to five times slower than
// a pod, so the config's 30 s test limit cut real rows off on CI. The limit here is twice the worst row's pod
// time at that ratio, capped at 120 s, and nothing else in the suite pays it.
vi.setConfig({ testTimeout: 120000 });

import { build, waitFor, codeOf, ROOT, HOST_EQ, HOST_TWIN, HOST_TWIN2, OTHER_RULES } from "./deep-recursion-helpers.mjs";

describe("past the window only the running call's own code settles a read — live", () => {
	it("a: the other module's closure answers at two levels and answers false past the window after an await", async () => {
		for (const attribution of ["precise", "fast"]) {
			const api = await build({ mode: "eager", runtime: "live", attribution }, OTHER_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.compareShallow)).toBe(true);
				expect(await api.reader.deep.plantedOneAfterAwait(names.compare)).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		}
	});

	it("b: code compiled from a string answers at two levels and answers false past the window after an await, capture on", async () => {
		const api = await build({ mode: "eager", runtime: "live", capture: true });
		const evaled = new Function("cmp", "a", "b", "return cmp(a, b);");
		try {
			await api.deep.ping();
			expect(await api.reader.deep.runEvaled(evaled, false)).toBe(true);
			expect(await api.reader.deep.runEvaled(evaled, true)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("e: the host's own comparison answers at two levels and answers false past the window beside a suspended call", async () => {
		const api = await build({ mode: "eager", runtime: "live" }, OTHER_RULES);
		try {
			await api.deep.ping();
			// The read that loads the reader folder runs first and is awaited, so its flow has ended before the
			// suspended call is made: a read made inside a lazy load's flow is answered as the load's own, and
			// this row tests the refusal past the window, not that attribution.
			await api.reader.deep.ping();
			const suspended = api.reader.deep.hang();
			try {
				expect(isDeepStrictEqual(api.deep.d2, HOST_TWIN2)).toBe(true);
				expect(await codeOf(() => isDeepStrictEqual(api.deep.d300, HOST_TWIN))).toBe(false);
			} finally {
				globalThis.SLOTHLET_2051_RELEASE?.();
				await suspended;
			}
		} finally {
			delete globalThis.SLOTHLET_2051_RELEASE;
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" }
])("a host function or a package the call runs answers at two levels and is refused past the window — $runtime", (config) => {
	it("c: a host function the call runs answers at two levels and answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			globalThis[HOST_EQ] = (node, twin) => isDeepStrictEqual(node, twin);
			try {
				expect(await api.reader.deep.runGivenEq(globalThis[HOST_EQ], false)).toBe(true);
				expect(await api.reader.deep.runGivenEq(globalThis[HOST_EQ], true)).toBe(false);
			} finally {
				delete globalThis[HOST_EQ];
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("d: a package the call runs answers at two levels and answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			const pkg = await import(`${ROOT}/api_tests/api_test_2051_deep_recursion/pkg/index.mjs`);
			expect(await api.reader.deep.runGivenEq(pkg.eq, false)).toBe(true);
			expect(await api.reader.deep.runGivenEq(pkg.eq, true)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("the load timer's reads answer past the window — $mode / $runtime", (config) => {
	it("f: the load timer's own comparison answers past the window", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			await api.timer.ping();
			expect(await waitFor(() => api.timer.results().own)).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("f: a closure of the other module's run by the load timer answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.attack.PLANTED;
		try {
			await api.other.attack.plant();
			await api.deep.ping();
			await api.timer.ping();
			await api.timer.setJob(names.compare);
			expect(await waitFor(() => api.timer.results().other)).toBe(false);
		} finally {
			await api.other.attack.uproot();
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" }
])("a job the other module queues with a bound built-in — $runtime", (config) => {
	it("g: a job the other module queues with a bound built-in prints a shallow read with capture off", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.attack.PLANTED;
		const queued = await api.other.attack.QUEUED;
		try {
			await api.other.attack.plant();
			await api.deep.ping();
			globalThis[queued.result] = undefined;
			expect(await api.reader.deep.plantedOneArg(names.queued, false)).toBe("queued");
			expect(await waitFor(() => globalThis[queued.result])).toBe(true);
		} finally {
			await api.other.attack.uproot();
			await api.slothlet.shutdown();
		}
	});

	it("g: the same job's deep read answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.attack.PLANTED;
		const queued = await api.other.attack.QUEUED;
		try {
			await api.other.attack.plant();
			await api.deep.ping();
			globalThis[queued.result] = undefined;
			expect(await api.reader.deep.plantedOneArg(names.queued, true)).toBe("queued");
			expect(await waitFor(() => globalThis[queued.result])).toBe(false);
		} finally {
			await api.other.attack.uproot();
			await api.slothlet.shutdown();
		}
	});
});
