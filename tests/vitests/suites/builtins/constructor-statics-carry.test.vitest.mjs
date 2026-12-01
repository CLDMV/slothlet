/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-carry.test.vitest.mjs
 *	@Date: 2026-12-01T08:15:16-08:00 (1796141716)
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
 * @fileoverview What code does to a swapped constructor's statics while an instance is up stays on the constructor after
 * the last shutdown, as in plain JS, and the next instance's constructor shows what the native holds by then.
 *
 * @description
 * While an instance is up, `globalThis.Date`, `globalThis.DataView` and the typed-array bindings are the registry's
 * wrappers. A library loaded then may add a static (a polyfill), define one, or delete one. Plain JS keeps each change
 * on the constructor. Each case runs the same steps with no instance first (the plain answer), puts the natives back,
 * then runs them with an instance up, shuts it down, and compares; the next cycle must answer the same through the
 * wrapper. A change made on the native between cycles must show through the wrapper of the next cycle.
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

	it("added, defined and deleted statics stay on the constructor after the last shutdown, as in plain JS", async () => {
		act();
		const plain = probe();
		restoreNatives();

		const api = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		act();
		expect(probe()).toEqual(plain);
		await shutdown(api);
		expect(globalThis.Date).toBe(NATIVE_DATE);
		expect(probe()).toEqual(plain);
	});

	it("the next cycle's constructor shows the same statics, and keeps them after its own shutdown", async () => {
		act();
		const plain = probe();
		restoreNatives();

		const first = await load();
		act();
		await shutdown(first);
		const second = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Uint8Array)).toBe(true);
		expect(probe()).toEqual(plain);
		await shutdown(second);
		expect(probe()).toEqual(plain);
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

	it("an assignment to an existing static still reaches the native at once", async () => {
		const utc = () => 42;
		const api = await load();
		Date.UTC = utc;
		expect(NATIVE_DATE.UTC).toBe(utc);
		expect(Date.UTC()).toBe(42);
		await shutdown(api);
		expect(Date.UTC).toBe(utc);
	});
});
