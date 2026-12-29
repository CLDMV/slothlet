/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructs-over-fronts.test.vitest.mjs
 *	@Date: 2026-11-30T21:19:35-08:00 (1796102375)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:39-08:00 (1798581039)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Typed arrays, `DataView`s and `Date`s built over another module's value answer as plain JavaScript,
 * except that a caller who may not write the buffer gets a held, read-only, live view (D1).
 *
 * @description
 * Fixture `api_tests/api_test_builtin_brand/`, rows in its `lib/constructs.mjs`. Every row also runs on the plain twin
 * (the owner's value made by the same table, the global constructor, no slothlet):
 * - `new Uint8Array(u8Node)` copies: a real typed array whose writes never reach the owner;
 * - `new Uint8Array(abNode)` / `new DataView(abNode)` (and over a `SharedArrayBuffer`): the host, the writer and every
 *   caller with permissions off share the owner's memory, as plain JavaScript does; the reader gets a view that reads
 *   live (it sees the owner's later write) and refuses its own write, the owner's bytes unchanged;
 * - a subclass of the constructor, or `Reflect.construct` with a foreign `new.target`: plain JavaScript for the host,
 *   the writer and permissions off; refused for the reader;
 * - `new Date(dateNode)` (and a `Date` subclass): the same time to the millisecond, for everyone;
 * - the reader using the global constructor, the constructor the owner hands it, or `constructor` read off the owner's
 *   value: the same results.
 * Matrix: eager/lazy × async/live × permissions off / on precise / on fast.
 *
 * Contract assumptions: none on the registry; only built-in behaviour is observed. The reader's held view is a Proxy
 * (as `selfDataView` makes for shared memory today) that `ArrayBuffer.isView` classifies as a view.
 * @module tests/vitests/suites/builtins/constructs-over-fronts
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { CONFIGS, constructsModule, loadBrandInstance } from "../../setup/builtin-brand-harness.mjs";

const { CONSTRUCT_ROWS, constructRow, constructTwin } = await constructsModule();

const twins = new Map();
const twinsUnwritten = new Map();

beforeAll(async () => {
	for (const row of CONSTRUCT_ROWS) {
		twins.set(row.id, await constructTwin(row));
		twinsUnwritten.set(row.id, await constructTwin({ ...row, noWrite: true }));
	}
});

/**
 * What a caller who may not write the owner's buffer must get for a row.
 * @param {object} row - The row.
 * @param {object} result - What it got.
 * @returns {void}
 */
function expectHeld(row, result) {
	const twin = twins.get(row.id);
	if (row.op === "copy" || row.op === "date" || row.ctor === "Date") {
		expect(result).toEqual(twin);
		return;
	}
	if (row.op === "share") {
		// A held view: a Proxy, classified as a view like the twin's real one.
		expect(result.built).toEqual({ value: { ...twin.built.value, real: false } });
		expect(result.first).toEqual(twin.first);
		expect(result.live).toEqual(twin.live);
		expect(result.write.threw).toBeTruthy();
		expect(result.write.code).toBeTruthy();
		expect(result.state).toEqual(twinsUnwritten.get(row.id).state);
		return;
	}
	expect(result.built.threw).toBeTruthy();
	expect(result.built.code).toBeTruthy();
	expect(result.state).toEqual(twin.state);
}

describe.each(CONFIGS)("constructions over another module's value > $label", (config) => {
	let api;

	beforeAll(async () => {
		api = await loadBrandInstance(config);
	});

	afterAll(async () => {
		api = await shutdownTestApi(api);
	});

	it.each(CONSTRUCT_ROWS.map((row) => [row.id, row]))("host on the node: %s", async (_id, row) => {
		const result = await constructRow(row, {
			target: () => api.owner[row.kind],
			ctor: (name) => globalThis[name],
			poke: (index, byte) => api.owner.poke(row.kind, index, byte),
			reset: () => api.owner.reset(row.kind),
			state: () => api.owner.state(row.kind)
		});
		expect(result).toEqual(twins.get(row.id));
	});

	it.each(CONSTRUCT_ROWS.map((row) => [row.id, row]))("writer through self: %s", async (_id, row) => {
		expect(await api.writer.construct({ row, source: "global" })).toEqual(twins.get(row.id));
	});

	describe.each(["global", "handed", "fromValue"])("reader, constructor from %s", (source) => {
		it.each(CONSTRUCT_ROWS.map((row) => [row.id, row]))("%s", async (_id, row) => {
			const result = await api.reader.construct({ row, source });
			if (config.on) expectHeld(row, result);
			else expect(result).toEqual(twins.get(row.id));
			if (source !== "global") expect(result).toEqual(await api.reader.construct({ row, source: "global" }));
		});
	});
});
