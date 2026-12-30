/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-unit-third-party.test.vitest.mjs
 *	@Date: 2026-12-01T08:14:54-08:00 (1796141694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:35:42-08:00 (1796142942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A constructor's global binding and its `prototype.constructor` stay a pair when a third party swaps the
 * binding while an instance is up and puts back what it found after the last shutdown (the fake-timers pattern).
 *
 * @description
 * A fake-timers library captures `globalThis.Date`, installs a fake, and later puts back what it captured. When it
 * captured the registry's wrapper W while an instance was up and puts W back after the last shutdown, the process must
 * answer as plain JS does with the same library and no slothlet: `new Date().constructor === Date`,
 * `Date.prototype.constructor === Date`, and the statics answer. The expected values come from running the same steps
 * with no instance before the first one loads. The opposite split (a third party replacing only
 * `Date.prototype.constructor`) must also end as plain JS does: the binding back to the native, the third party's
 * `constructor` kept.
 * @module tests/vitests/suites/builtins/constructor-unit-third-party
 */

import path from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeNativeRestorer } from "../../setup/child-env.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const NATIVE_DATE = globalThis.Date;
const NATIVE_CONSTRUCTOR = NATIVE_DATE.prototype.constructor;

/**
 * What the process answers about `Date` now.
 * @returns {object} The answers.
 */
function probe() {
	const D = globalThis.Date;
	return {
		constructorIsDate: new D(0).constructor === D,
		prototypeConstructorIsDate: D.prototype.constructor === D,
		nowType: typeof D.now,
		nowIsNumber: typeof D.now() === "number",
		utc: D.UTC(2000, 0, 2),
		parse: D.parse("2000-01-02T00:00:00Z"),
		time: new D(86_400_000).getTime(),
		instanceOf: new D(0) instanceof D
	};
}

/**
 * The fake-timers pattern: capture `Date`, install a fake, run `during`, put the captured one back after `after` ran.
 * @param {function(): Promise<void>} during - What happens while the fake is in.
 * @returns {Promise<object>} The probe after the captured `Date` is back.
 */
async function fakeTimersAround(during) {
	const captured = globalThis.Date;
	globalThis.Date = class FakeDate extends captured {};
	await during();
	globalThis.Date = captured;
	return probe();
}

/** Put the natives back whatever a case left. */
const restoreNatives = makeNativeRestorer(NATIVE_DATE, NATIVE_CONSTRUCTOR);

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("builtins > a constructor unit a third party splits > $mode / $runtime", ({ mode, runtime }) => {
	const instances = [];
	const load = async () => {
		const api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
		instances.push(api);
		return api;
	};
	const shutdown = async (api) => {
		instances.splice(instances.indexOf(api), 1);
		await api.shutdown();
	};

	afterEach(async () => {
		vi.useRealTimers();
		for (const api of instances.splice(0)) await api.shutdown();
		restoreNatives();
	});

	it("a binding captured while up and put back after the last shutdown answers as plain JS", async () => {
		// Plain JS: the same steps with no instance.
		const plain = await fakeTimersAround(async () => {});
		restoreNatives();

		const api = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		const after = await fakeTimersAround(() => shutdown(api));
		expect(after).toEqual(plain);
	});

	it("vi.useFakeTimers() while up, vi.useRealTimers() after the last shutdown, answers as plain JS", async () => {
		vi.useFakeTimers({ now: 0 });
		vi.useRealTimers();
		const plain = probe();

		const api = await load();
		vi.useFakeTimers({ now: 0 });
		await shutdown(api);
		vi.useRealTimers();
		expect(probe()).toEqual(plain);
	});

	it("the next cycle after the split takes both keys back to the native at its end", async () => {
		const api = await load();
		const W = globalThis.Date;
		await fakeTimersAround(() => shutdown(api));
		expect(globalThis.Date).toBe(W);
		const second = await load();
		expect(globalThis.Date).toBe(W);
		await shutdown(second);
		expect(globalThis.Date).toBe(NATIVE_DATE);
		expect(NATIVE_DATE.prototype.constructor).toBe(NATIVE_DATE);
	});

	it("a prototype.constructor replaced while up keeps the replacement; the binding goes back to the native", async () => {
		const replacement = function Replacement() {};
		// Plain JS: the binding is the native and the prototype keeps what was written.
		NATIVE_DATE.prototype.constructor = replacement;
		const plain = { binding: globalThis.Date === NATIVE_DATE, constructor: NATIVE_DATE.prototype.constructor === replacement };
		restoreNatives();

		const api = await load();
		NATIVE_DATE.prototype.constructor = replacement;
		await shutdown(api);
		expect({ binding: globalThis.Date === NATIVE_DATE, constructor: NATIVE_DATE.prototype.constructor === replacement }).toEqual(plain);
	});
});
