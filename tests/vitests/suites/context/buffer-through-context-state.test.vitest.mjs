/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/buffer-through-context-state.test.vitest.mjs
 *	@Date: 2026-11-30T00:54:20-08:00 (1796028860)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:54-08:00 (1797751434)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A Buffer one leaf keeps in context.state and another leaf hands back is still the caller's Buffer.
 *
 * @description
 * The host passes a Buffer to one leaf, which keeps it in a store on `context.state`; a second leaf later returns it.
 * The caller gets the same Buffer it passed, whatever its size, and Buffer methods work on it; 3.24.0 handed a Buffer of
 * a few kilobytes back as a Proxy, which Buffer methods refuse (#1093).
 * @module tests/vitests/suites/context/buffer-through-context-state
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_buffer_context_state/api");

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("a Buffer kept in context.state and handed back — %s / %s", (mode, runtime) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("is the Buffer the caller passed, and Buffer methods work on it", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, context: { state: {} } });
		const pdf = Buffer.from("%PDF-1.4 test");
		await api.files.create({ id: "f1", data: pdf });
		const { data } = await api.files.content("f1");
		expect(Buffer.isBuffer(data)).toBe(true);
		expect(data).toBe(pdf);
		expect(data.equals(pdf)).toBe(true);
		expect(data.toString()).toBe("%PDF-1.4 test");
		expect(data.byteLength).toBe(pdf.byteLength);
	});

	it.each([16, 5000, 20000])("hands back a %i-byte Buffer as the same Buffer", async (size) => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, context: { state: {} } });
		const bytes = Buffer.alloc(size, 7);
		await api.files.create({ id: "big", data: bytes });
		const { data } = await api.files.content("big");
		expect(data).toBe(bytes);
		expect(data.byteLength).toBe(size);
		expect(data.equals(bytes)).toBe(true);
	});

	it("hands back a Buffer the module made as a Buffer the caller can use", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, context: { state: {} } });
		const pdf = Buffer.from("%PDF-1.4 test");
		await api.files.create({ id: "f1", data: pdf });
		const { data, slice, view } = await api.files.made("f1");
		expect(Buffer.isBuffer(data)).toBe(true);
		expect(data.equals(pdf)).toBe(true);
		expect(data.toString()).toBe("%PDF-1.4 test");
		expect(data.byteLength).toBe(pdf.byteLength);
		expect(slice.toString()).toBe("%PDF");
		expect(view.byteLength).toBe(pdf.byteLength);
		expect(Buffer.from(view).equals(pdf)).toBe(true);
	});
});
