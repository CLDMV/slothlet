/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/mocks-and-fake-timers.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T15:20:51-08:00 (1796167251)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `vi.spyOn(Date, "now")` and `vi.useFakeTimers()` keep working around the swapped `Date` constructor,
 * at every step of an instance's life.
 *
 * @description
 * While any instance is up, `globalThis.Date` is the registry's constructor wrapper W, whose statics are data copies of
 * the native's, taken as W goes on. Each case steps through: a spy or fake timers set before
 * load or while installed, restored before or after the last shutdown, and checks `Date.now()`, `new Date()` and which
 * function `globalThis.Date` is at every step:
 *
 * - a spy put on `Date.now` before load sits on the native and W's copy; restoring it restores the native's, and W's
 *   copy from the next cycle on (the stated limit);
 * - a spy put on while installed sits on W: reached while installed and again in the next cycle (the same W comes back),
 *   not reached between the last shutdown and `mockRestore()` (the stated divergence, R9);
 * - fake timers set before load: the `Date` family is left alone (`status().unavailable` names it), the fake stays;
 * - fake timers set while installed: the fake answers; at the last shutdown it is not W, so it stays; restoring the
 *   timers after that puts W back, which the next cycle adopts and restores to the native at its end (B6).
 *
 * The native `Date`, `Date.now` and `Map.prototype.get` are captured when this file loads, before any instance.
 * Which function `globalThis.Date` is at each step is the design's statement (B3.3, B6), not a plain-JS answer: plain
 * JS has no wrapper. Times are compared with what the native clock or the fake clock gives.
 *
 * Contract assumptions (no registry contract was published in CONTRACTS.md when this was written; names from
 * 981-design-v4.md B1/B5): the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]` with `isWrapper(fn)` and
 * `status()` → `{ installed, unavailable: [names], cycle }`; an unavailable `Date` family is listed under a name that
 * contains `Date`.
 * @module tests/vitests/suites/builtins/mocks-and-fake-timers
 */

import path from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/** The natives, before any instance of this file loads. */
const NATIVE_DATE = globalThis.Date;
const NATIVE_NOW = NATIVE_DATE.now;
const NATIVE_MAP_GET = Map.prototype.get;
const NATIVE_CONSTRUCTOR = NATIVE_DATE.prototype.constructor;

/** A time the spy and the fake clock report, an hour before the native clock's now. */
const MOCKED = NATIVE_NOW() - 3_600_000;

/**
 * Whether the registry calls a function one of its wrappers.
 * @param {Function} fn - The function.
 * @returns {boolean} Whether it is a registry wrapper.
 */
function isWrapper(fn) {
	return globalThis[REGISTRY]?.isWrapper?.(fn) === true;
}

/**
 * Whether a time is from the native clock now: at or after `since`, at or before the native clock's now.
 * @param {number} time - The time.
 * @param {number} since - The native clock before the call.
 * @returns {boolean} Whether it is.
 */
function isNativeTime(time, since) {
	return time >= since && time <= NATIVE_NOW.call(NATIVE_DATE);
}

/**
 * Assert the brand wrappers are installed: `globalThis.Date` and `Map.prototype.get` are registry wrappers.
 * @returns {Function} The installed `Date` wrapper.
 */
function expectInstalled() {
	expect(isWrapper(Map.prototype.get), "Map.prototype.get is a registry wrapper").toBe(true);
	expect(Map.prototype.get).not.toBe(NATIVE_MAP_GET);
	return globalThis.Date;
}

/** Assert every native is back. */
function expectNatives() {
	expect(globalThis.Date).toBe(NATIVE_DATE);
	expect(NATIVE_DATE.prototype.constructor).toBe(NATIVE_CONSTRUCTOR);
	expect(Map.prototype.get).toBe(NATIVE_MAP_GET);
}

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

describe.each(MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime }))))(
	"Date spies and fake timers around the swapped constructor > $mode / $runtime",
	({ mode, runtime }) => {
		const instances = [];

		/**
		 * Load an instance.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
			instances.push(api);
			return api;
		}

		/**
		 * Shut an instance down.
		 * @param {object} api - The api.
		 * @returns {Promise<void>}
		 */
		async function shutdown(api) {
			await api.shutdown();
			instances.splice(instances.indexOf(api), 1);
		}

		afterEach(async () => {
			vi.useRealTimers();
			vi.restoreAllMocks();
			for (const api of instances.splice(0)) await api.shutdown();
		});

		it("a spy set before load, restored before the last shutdown", async () => {
			const spy = vi.spyOn(Date, "now").mockReturnValue(MOCKED);
			const api = await load();
			const W = expectInstalled();
			expect(isWrapper(W), "globalThis.Date is the registry's wrapper").toBe(true);
			expect(Date.now()).toBe(MOCKED);
			const since = NATIVE_NOW.call(NATIVE_DATE);
			expect(isNativeTime(new Date().getTime(), since)).toBe(true);
			spy.mockRestore();
			// The stated limit: the restore lands on the native, and the wrapper's copy, taken at load, is the spy until the
			// last shutdown.
			expect(Date.now).not.toBe(NATIVE_NOW);
			expect(NATIVE_DATE.now).toBe(NATIVE_NOW);
			await shutdown(api);
			expectNatives();
			expect(Date.now).toBe(NATIVE_NOW);
			const next = await load();
			expect(isWrapper(globalThis.Date)).toBe(true);
			expect(Date.now).toBe(NATIVE_NOW);
			expect(isNativeTime(Date.now(), since)).toBe(true);
			await shutdown(next);
		});

		it("a spy set before load, restored after the last shutdown", async () => {
			const spy = vi.spyOn(Date, "now").mockReturnValue(MOCKED);
			const api = await load();
			expect(isWrapper(expectInstalled())).toBe(true);
			expect(Date.now()).toBe(MOCKED);
			await shutdown(api);
			expect(globalThis.Date).toBe(NATIVE_DATE);
			expect(Date.now()).toBe(MOCKED);
			spy.mockRestore();
			expectNatives();
			expect(Date.now).toBe(NATIVE_NOW);
		});

		it("a spy set while installed, restored before the last shutdown", async () => {
			const api = await load();
			const W = expectInstalled();
			expect(isWrapper(W)).toBe(true);
			const spy = vi.spyOn(Date, "now").mockReturnValue(MOCKED);
			expect(Date.now()).toBe(MOCKED);
			const since = NATIVE_NOW.call(NATIVE_DATE);
			expect(isNativeTime(new Date().getTime(), since)).toBe(true);
			spy.mockRestore();
			expect(isNativeTime(Date.now(), since)).toBe(true);
			expect(globalThis.Date).toBe(W);
			await shutdown(api);
			expectNatives();
			expect(Date.now).toBe(NATIVE_NOW);
		});

		it("a spy set while installed, restored after the last shutdown, reached again in the next cycle", async () => {
			const first = await load();
			const W = expectInstalled();
			expect(isWrapper(W)).toBe(true);
			const spy = vi.spyOn(Date, "now").mockReturnValue(MOCKED);
			expect(Date.now()).toBe(MOCKED);
			await shutdown(first);
			expect(globalThis.Date).toBe(NATIVE_DATE);
			// The stated divergence (B3.3, R9): the spy sits on W, which is no longer the global binding.
			const since = NATIVE_NOW.call(NATIVE_DATE);
			expect(isNativeTime(Date.now(), since)).toBe(true);
			const second = await load();
			expect(globalThis.Date).toBe(W);
			expect(Date.now()).toBe(MOCKED);
			spy.mockRestore();
			expect(isNativeTime(Date.now(), since)).toBe(true);
			await shutdown(second);
			expectNatives();
			expect(Date.now).toBe(NATIVE_NOW);
		});

		it("fake timers set before load, restored before the last shutdown", async () => {
			vi.useFakeTimers({ now: MOCKED });
			const FAKE = globalThis.Date;
			const fakeConstructor = NATIVE_DATE.prototype.constructor;
			expect(FAKE).not.toBe(NATIVE_DATE);
			const api = await load();
			expectInstalled();
			expect(globalThis.Date).toBe(FAKE);
			expect(NATIVE_DATE.prototype.constructor).toBe(fakeConstructor);
			expect(globalThis[REGISTRY].status().unavailable.some((name) => String(name).includes("Date"))).toBe(true);
			expect(Date.now()).toBe(MOCKED);
			expect(new Date().getTime()).toBe(MOCKED);
			vi.useRealTimers();
			expect(globalThis.Date).toBe(NATIVE_DATE);
			await shutdown(api);
			expectNatives();
		});

		it("fake timers set before load, restored after the last shutdown", async () => {
			vi.useFakeTimers({ now: MOCKED });
			const FAKE = globalThis.Date;
			const api = await load();
			expectInstalled();
			expect(globalThis.Date).toBe(FAKE);
			await shutdown(api);
			expect(globalThis.Date).toBe(FAKE);
			expect(Date.now()).toBe(MOCKED);
			vi.useRealTimers();
			expectNatives();
		});

		it("fake timers set while installed, restored before the last shutdown", async () => {
			const api = await load();
			const W = expectInstalled();
			expect(isWrapper(W)).toBe(true);
			vi.useFakeTimers({ now: MOCKED });
			const FAKE = globalThis.Date;
			expect(FAKE).not.toBe(W);
			expect(Date.now()).toBe(MOCKED);
			expect(new Date().getTime()).toBe(MOCKED);
			vi.useRealTimers();
			expect(globalThis.Date).toBe(W);
			await shutdown(api);
			expectNatives();
		});

		it("fake timers set while installed, restored after the last shutdown: the next cycle adopts the wrapper", async () => {
			const first = await load();
			const W = expectInstalled();
			expect(isWrapper(W)).toBe(true);
			vi.useFakeTimers({ now: MOCKED });
			const FAKE = globalThis.Date;
			await shutdown(first);
			// Not the wrapper at uninstall, so left as it is.
			expect(globalThis.Date).toBe(FAKE);
			expect(Date.now()).toBe(MOCKED);
			vi.useRealTimers();
			// The timers put back what they found: the wrapper, a pure pass-through on its own.
			expect(globalThis.Date).toBe(W);
			expect(new Date(0).getTime()).toBe(new NATIVE_DATE(0).getTime());
			const since = NATIVE_NOW.call(NATIVE_DATE);
			expect(isNativeTime(Date.now(), since)).toBe(true);
			const second = await load();
			expect(globalThis.Date).toBe(W);
			await shutdown(second);
			expectNatives();
		});
	}
);
