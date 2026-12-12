/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-restore.test.vitest.mjs
 *	@Date: 2026-12-01T10:39:35-08:00 (1796150375)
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
 * @fileoverview A temporary change to a swapped constructor's statics, made while an instance is up and undone through
 * the constructor the library read, never outlives the undo, whether it comes before or after the last shutdown.
 *
 * @description
 * A stubbing library (sinon style) reads `globalThis.Date`, saves a static's descriptor, defines a stub over it, and
 * later defines the saved descriptor back on the object it read. A test helper may add a static (to `Date` and to
 * `Uint8Array`) and delete it again, or delete one and define it back, the same way. While an instance is up the object it read is the registry's wrapper
 * W. An `afterEach` that shuts the instance down before the library's restore is common, so the undo can land on W
 * after W has stopped being the global binding. Plain JS ends with the language's statics in every order. Each case
 * runs the same steps with no instance first (the plain answer), puts the natives back, then runs them with an instance.
 * @module tests/vitests/suites/builtins/constructor-statics-restore
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const NATIVE_DATE = globalThis.Date;
const NATIVE_U8 = globalThis.Uint8Array;
const NOW = Object.getOwnPropertyDescriptor(NATIVE_DATE, "now");
const PARSE = Object.getOwnPropertyDescriptor(NATIVE_DATE, "parse");

/**
 * The library's three temporary changes, each split into the change and its undo on the object it read.
 * @returns {{change: function(): void, undo: function(): void}} The steps.
 */
function library() {
	const D = globalThis.Date;
	const U8 = globalThis.Uint8Array;
	const saved = {
		now: Object.getOwnPropertyDescriptor(D, "now"),
		parse: Object.getOwnPropertyDescriptor(D, "parse")
	};
	return {
		change() {
			// sinon style: a data stub defined over the static.
			Object.defineProperty(D, "now", { value: () => 42, writable: true, enumerable: false, configurable: true });
			// A static deleted, and two added.
			delete D.parse;
			D.extra = () => "extra";
			U8.extra = () => "extra";
		},
		undo() {
			Object.defineProperty(D, "now", saved.now);
			Object.defineProperty(D, "parse", saved.parse);
			delete D.extra;
			delete U8.extra;
		}
	};
}

/**
 * What the global constructors answer about those statics now.
 * @returns {object} The answers.
 */
function probe() {
	return {
		nowIsLanguages: Date.now === NOW.value,
		nowType: typeof Date.now(),
		parseIsLanguages: Date.parse === PARSE.value,
		parse: Date.parse("2000-01-02T00:00:00Z"),
		extra: Object.hasOwn(Date, "extra"),
		u8Extra: Object.hasOwn(Uint8Array, "extra"),
		nativeNow: Object.getOwnPropertyDescriptor(NATIVE_DATE, "now").value === NOW.value,
		nativeParse: Object.getOwnPropertyDescriptor(NATIVE_DATE, "parse")?.value === PARSE.value,
		nativeExtra: Object.hasOwn(NATIVE_DATE, "extra"),
		nativeU8Extra: Object.hasOwn(NATIVE_U8, "extra")
	};
}

/** Put every native static back as it was. */
function restoreNatives() {
	globalThis.Date = NATIVE_DATE;
	globalThis.Uint8Array = NATIVE_U8;
	Object.defineProperty(NATIVE_DATE, "now", NOW);
	Object.defineProperty(NATIVE_DATE, "parse", PARSE);
	delete NATIVE_DATE.extra;
	delete NATIVE_U8.extra;
}

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("builtins > a temporary change to a swapped constructor's statics > $mode / $runtime", ({ mode, runtime }) => {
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

	it("undone after the last shutdown, through the constructor it read: the language's statics, as in plain JS", async () => {
		const steps = library();
		steps.change();
		steps.undo();
		const plain = probe();
		restoreNatives();

		const api = await load();
		expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
		const during = library();
		during.change();
		expect(Date.now()).toBe(42);
		await shutdown(api);
		during.undo();
		expect(probe()).toEqual(plain);
	});

	it("undone before the last shutdown: the language's statics, as in plain JS", async () => {
		const steps = library();
		steps.change();
		steps.undo();
		const plain = probe();
		restoreNatives();

		const api = await load();
		const during = library();
		during.change();
		during.undo();
		await shutdown(api);
		expect(probe()).toEqual(plain);
	});

	it("undone in the next cycle: the language's statics after that cycle, as in plain JS", async () => {
		const steps = library();
		steps.change();
		steps.undo();
		const plain = probe();
		restoreNatives();

		const first = await load();
		const during = library();
		during.change();
		await shutdown(first);
		const second = await load();
		during.undo();
		await shutdown(second);
		expect(probe()).toEqual(plain);
	});
});
