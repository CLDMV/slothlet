/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-carry.test.vitest.mjs
 *	@Date: 2026-12-01T08:15:16-08:00 (1796141716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T17:05:52-08:00 (1796173552)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What code adds, defines or deletes on a swapped constructor's statics while an instance is up answers as
 * in plain JS while that constructor is the global binding, and is never carried to the native: after the last shutdown
 * the native's statics are as they were, and the next cycle's constructor is a fresh copy of the native's, without the
 * change. A change made on the native between cycles shows through the next cycle's constructor.
 *
 * @description
 * While an instance is up, `globalThis.Date`, `globalThis.DataView` and the typed-array bindings are the registry's
 * wrappers. A library loaded then may add a static (a polyfill), define one, or delete one. The change lands on the
 * wrapper, and stays there: a library that made it may undo it on the object it read after the last shutdown, and a
 * change carried to the native would outlive that undo (`constructor-statics-restore`). This is the documented limit in
 * BUILTINS.md ("A constructor's statics are copies"). Each case runs the same steps with no instance first (the plain
 * answer), and the native's own answer before the steps, puts the natives back, then runs them with an instance up.
 * @module tests/vitests/suites/builtins/constructor-statics-carry
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const NATIVE_DATE = globalThis.Date;
const NATIVE_U8 = globalThis.Uint8Array;
const NATIVE_DATAVIEW = globalThis.DataView;
const PARSE = Object.getOwnPropertyDescriptor(NATIVE_DATE, "parse");
const UTC = Object.getOwnPropertyDescriptor(NATIVE_DATE, "UTC");

function polyfill() {
	return "polyfill";
}
function tz() {
	return "tz";
}

/** What a library does while an instance is up. */
function act() {
	Uint8Array.fromPolyfill = polyfill;
	Object.defineProperty(Date, "tz", { value: tz, writable: true, enumerable: false, configurable: true });
	delete Date.parse;
	Object.defineProperty(DataView, "label", { get: () => "label", enumerable: true, configurable: true });
}

/**
 * What the global constructors answer about those statics now.
 * @returns {object} The answers.
 */
function probe() {
	const describe = (host, key) => {
		const d = Object.getOwnPropertyDescriptor(host, key);
		return d === undefined ? "absent" : { enumerable: d.enumerable, configurable: d.configurable };
	};
	return {
		polyfill: Uint8Array.fromPolyfill === polyfill ? "the polyfill" : typeof Uint8Array.fromPolyfill,
		polyfillCall: typeof Uint8Array.fromPolyfill === "function" ? Uint8Array.fromPolyfill() : null,
		polyfillOwn: Object.hasOwn(Uint8Array, "fromPolyfill"),
		tz: typeof Date.tz === "function" ? Date.tz() : typeof Date.tz,
		tzOwn: describe(Date, "tz"),
		parse: typeof Date.parse,
		parseOwn: Object.hasOwn(Date, "parse"),
		label: DataView.label,
		labelOwn: describe(DataView, "label"),
		utc: Date.UTC(2000, 0, 2)
	};
}

/** Put every native static back as it was. */
function restoreNatives() {
	globalThis.Date = NATIVE_DATE;
	globalThis.Uint8Array = NATIVE_U8;
	globalThis.DataView = NATIVE_DATAVIEW;
	delete NATIVE_U8.fromPolyfill;
	delete NATIVE_DATE.tz;
	delete NATIVE_DATE.between;
	delete NATIVE_DATAVIEW.label;
	Object.defineProperty(NATIVE_DATE, "parse", PARSE);
	Object.defineProperty(NATIVE_DATE, "UTC", UTC);
}

describe("builtins > statics changed on a swapped constructor while an instance is up", () => {
	const instances = [];
	const load = async () => {
		const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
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

	it("added, defined and deleted statics answer as in plain JS while up, and never reach the native", async () => {
		const untouched = probe();
		act();
		const plain = probe();
		restoreNatives();

		const api = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		act();
		expect(probe()).toEqual(plain);
		await shutdown(api);
		expect(globalThis.Date).toBe(NATIVE_DATE);
		expect(probe()).toEqual(untouched);
	});

	it("the next cycle's constructor has the native's statics, without the change; the native never has it", async () => {
		const untouched = probe();

		const first = await load();
		act();
		await shutdown(first);
		expect(probe()).toEqual(untouched);
		const second = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Uint8Array)).toBe(true);
		expect(probe()).toEqual(untouched);
		await shutdown(second);
		expect(probe()).toEqual(untouched);
	});

	it("statics changed on the native between cycles show through the next cycle's constructor", async () => {
		const between = () => "between";
		NATIVE_DATE.between = between;
		delete NATIVE_DATE.parse;
		const plain = {
			between: typeof Date.between === "function" ? Date.between() : typeof Date.between,
			parse: Object.hasOwn(Date, "parse")
		};
		restoreNatives();

		const first = await load();
		await shutdown(first);
		NATIVE_DATE.between = between;
		delete NATIVE_DATE.parse;
		const second = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		expect({
			between: typeof Date.between === "function" ? Date.between() : typeof Date.between,
			parse: Object.hasOwn(Date, "parse")
		}).toEqual(plain);
		await shutdown(second);
	});

	it("an assignment to an existing static stays on the wrapper until the last shutdown; the next cycle has the native's", async () => {
		const utc = () => 42;
		const first = await load();
		Date.UTC = utc;
		expect(Date.UTC()).toBe(42);
		expect(NATIVE_DATE.UTC).toBe(UTC.value);
		await shutdown(first);
		expect(Date.UTC).toBe(UTC.value);
		const second = await load();
		expect(Date.UTC).toBe(UTC.value);
		await shutdown(second);
		expect(NATIVE_DATE.UTC).toBe(UTC.value);
	});
});
