/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-unit-native-put-back.test.vitest.mjs
 *	@Date: 2026-12-01T10:39:12-08:00 (1796150352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:11:37-08:00 (1796152297)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A library that captured the native `Date` before any instance loaded, swaps in a mock while an instance
 * is up and puts the native back before the last shutdown (the `mockdate` pattern) leaves `Date` as plain JS does.
 *
 * @description
 * `mockdate` reads `Date` when it is imported, so a test file that imports it before slothlet loads holds the native.
 * Its `set()` writes a mock over the global binding, and its `reset()` writes the native back. When the native is back
 * at the last shutdown, `Date.prototype.constructor` must be the native too: `new Date().constructor === Date` and
 * `Date.prototype.constructor === Date`, as with the same steps and no instance (the plain answer, taken first).
 * @module tests/vitests/suites/builtins/constructor-unit-native-put-back
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeNativeRestorer } from "../../setup/child-env.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

// Captured at import, before any instance, as `mockdate` does.
const NATIVE_DATE = globalThis.Date;
const NATIVE_CONSTRUCTOR = NATIVE_DATE.prototype.constructor;

/**
 * What the process answers about `Date` now.
 * @returns {object} The answers.
 */
function probe() {
	const D = globalThis.Date;
	return {
		bindingIsNative: D === NATIVE_DATE,
		constructorIsDate: new D(0).constructor === D,
		prototypeConstructorIsDate: D.prototype.constructor === D,
		prototypeConstructorText: Function.prototype.toString.call(D.prototype.constructor),
		utc: D.UTC(2000, 0, 2),
		time: new D(86_400_000).getTime(),
		instanceOf: new D(0) instanceof D
	};
}

/** `mockdate.set()`: a mock over the global binding. */
function set() {
	globalThis.Date = class MockDate extends NATIVE_DATE {};
}

/** `mockdate.reset()`: the `Date` captured at import goes back. */
function reset() {
	globalThis.Date = NATIVE_DATE;
}

/** Put the natives back whatever a case left. */
const restoreNatives = makeNativeRestorer(NATIVE_DATE, NATIVE_CONSTRUCTOR);

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("builtins > the native Date put back while an instance is up > $mode / $runtime", ({ mode, runtime }) => {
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
		for (const api of instances.splice(0)) await api.shutdown();
		restoreNatives();
	});

	it("a mock set and reset before the last shutdown leaves Date as plain JS does", async () => {
		set();
		reset();
		const plain = probe();
		restoreNatives();

		const api = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		set();
		reset();
		await shutdown(api);
		expect(probe()).toEqual(plain);
	});

	it("the native put back with no mock in between leaves Date as plain JS does", async () => {
		reset();
		const plain = probe();
		restoreNatives();

		const api = await load();
		reset();
		await shutdown(api);
		expect(probe()).toEqual(plain);
	});

	it("the next cycle installs both keys again and takes both down at its end", async () => {
		const first = await load();
		set();
		reset();
		await shutdown(first);
		const second = await load();
		const W = globalThis.Date;
		expect(globalThis[REGISTRY].isWrapper(W)).toBe(true);
		expect(W.prototype.constructor).toBe(W);
		expect(new W(0).constructor).toBe(W);
		await shutdown(second);
		expect(globalThis.Date).toBe(NATIVE_DATE);
		expect(NATIVE_DATE.prototype.constructor).toBe(NATIVE_DATE);
	});
});
