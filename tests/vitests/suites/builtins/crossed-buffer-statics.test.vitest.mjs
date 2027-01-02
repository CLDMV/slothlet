/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/crossed-buffer-statics.test.vitest.mjs
 *	@Date: 2026-12-01T08:14:07-08:00 (1796141647)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:40-08:00 (1798825420)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview `Atomics` statics and the typed-array and `DataView` constructors, called with a typed array or a buffer
 * another module handed over, or with an instance of a class extending `Int32Array`, `ArrayBuffer` or
 * `SharedArrayBuffer` that module code or the host constructs, answer as plain JavaScript does and as the value's own
 * member path does: `Atomics.load(a, 0)` is `a[0]`, and `new Uint8Array(b)` is built over `b`'s memory, never a silent
 * empty array.
 *
 * @description
 * The owner module hands the reader a buffer and a typed array that each carry a member of their own, so they cross as
 * views when the permission system is on. A view built over the buffer shares its memory, as in plain JavaScript, so a
 * write through it reaches the owner's buffer. Each step's outcome is compared with the same steps on plain values (the
 * twin). The class instances are made outside a run and inside one. Eager and lazy, async and live, permissions off and
 * on.
 *
 * Fixture: `api_tests/api_test_brand_crossed_buffers` (`lib/steps.mjs` holds the steps).
 * @module tests/vitests/suites/builtins/crossed-buffer-statics
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import {
	bufferSteps,
	dateSteps,
	handedSteps,
	makeClasses,
	runClassSteps,
	taggedBuffer,
	taggedInts
} from "../../../../api_tests/api_test_brand_crossed_buffers/lib/steps.mjs";

const FIXTURE = path.resolve("api_tests/api_test_brand_crossed_buffers");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow" } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/** The steps on plain values. */
const HANDED_TWIN = handedSteps({ buffer: taggedBuffer, ints: taggedInts });
const CLASS_TWIN = runClassSteps(makeClasses());
const POOL_TWIN = bufferSteps(() => new SharedArrayBuffer(8));
const WHEN_TWIN = dateSteps(() => new (class When extends Date {})(5));

describe("the plain twin", () => {
	it("reads, writes and builds over the values as plain JavaScript does", () => {
		expect(HANDED_TWIN.first).toEqual({ value: 7 });
		expect(HANDED_TWIN.buffer["new Uint8Array over it"]).toEqual({ value: 8 });
		expect(HANDED_TWIN.buffer["new DataView over it"]).toEqual({ value: 8 });
		expect(HANDED_TWIN.ints["Atomics.load answers as the member read"]).toEqual({ value: [9, 9] });
		expect(CLASS_TWIN.ints["Atomics.store writes what the member read then sees"]).toEqual({ value: [5, 5] });
		expect(CLASS_TWIN.buf["new Uint8Array over part of it"]).toEqual({ value: 3 });
		expect(CLASS_TWIN.shared["new Int32Array over it"]).toEqual({ value: 2 });
	});
});

describe.each(CONFIGS)("Atomics and constructors over handed values ($mode, $runtime, $label)", ({ mode, runtime, options }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture with the owner and the reader mounted, its files loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true, ...options });
		for (const name of ["owner", "reader"]) await api.slothlet.api.add(name, path.join(FIXTURE, name), { id: name });
		await api.kinds.ready();
		return api;
	}

	it("a reader's steps on the buffer and typed array the owner hands it answer as on plain values", async () => {
		await load();
		expect(await api.reader.check()).toEqual(HANDED_TWIN);
	});

	it("a reader's steps inside a run answer as on plain values", async () => {
		await load();
		expect(await api.slothlet.context.run({}, () => api.reader.check())).toEqual(HANDED_TWIN);
	});

	it("a view the reader builds over the owner's buffer shares its memory, and Atomics writes the owner's array", async () => {
		await load();
		await api.reader.write();
		expect(await api.owner.peek()).toEqual([3, 6]);
	});

	it("steps on instances of a module's own SharedArrayBuffer subclass a leaf returns answer as on plain buffers", async () => {
		await load();
		expect(
			bufferSteps(() => api.owner.pool()),
			"the host"
		).toEqual(POOL_TWIN);
		expect(await api.reader.checkPool(), "another module").toEqual(POOL_TWIN);
	});

	it("a module's own Date subclass a leaf returns is no buffer: constructors and statics answer as on a plain date", async () => {
		await load();
		expect(WHEN_TWIN["new Uint8Array over it"]).toEqual({ value: 0 });
		expect(
			dateSteps(() => api.owner.when()),
			"the host"
		).toEqual(WHEN_TWIN);
		expect(await api.reader.checkWhen(), "another module").toEqual(WHEN_TWIN);
	});

	it("module code's steps on instances it constructs through self answer as on plain classes", async () => {
		await load();
		expect(await api.maker.instances()).toEqual(CLASS_TWIN);
	});

	it("the host's steps on instances it constructs through api answer as on plain classes", async () => {
		await load();
		expect(runClassSteps(api.kinds)).toEqual(CLASS_TWIN);
	});

	it("module code's steps on instances it constructs inside a run answer as on plain classes", async () => {
		await load();
		expect(await api.slothlet.context.run({}, () => api.maker.instances())).toEqual(CLASS_TWIN);
	});

	it("the host's steps on instances it constructs inside a run answer as on plain classes", async () => {
		await load();
		expect(await api.slothlet.context.run({}, async () => runClassSteps(api.kinds))).toEqual(CLASS_TWIN);
	});
});
