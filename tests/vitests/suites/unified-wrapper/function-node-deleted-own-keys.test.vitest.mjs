/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/function-node-deleted-own-keys.test.vitest.mjs
 *	@Date: 2026-12-11T21:21:05-08:00 (1797052865)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:21:05-08:00 (1797052865)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A loaded function node lists a `name` or `length` deleted from it (#1355).
 *
 * @description
 * A function's own `name` and `length` are configurable, so plain JavaScript drops either one from the function's
 * keys once it is deleted. A node holding a function answers the same: not listed, not described, not its own.
 * @module tests/vitests/suites/unified-wrapper/function-node-deleted-own-keys
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_order");
const SELF_FILE_FIXTURE = resolve("api_tests/api_test_lazy_folder_self_file");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a loaded function node's deleted own keys ($mode, $runtime)", ({ mode, runtime }) => {
	it.each([
		["a file's function", FIXTURE, "ad"],
		["a folder's self-named function", SELF_FILE_FIXTURE, "w"]
	])("a name or length deleted from %s is gone, listed and described", async (___name, base, key) => {
		const expected = { name: null, length: null, own: [], listed: [] };
		api = await slothlet({ base, mode, runtime, silent: true });
		await api.ns;
		await api.ns[key];
		expect(api.slothlet.node(api.ns[key]).materialized).toBe(true);
		delete api.ns[key].name;
		delete api.ns[key].length;
		expect({
			name: Object.getOwnPropertyDescriptor(api.ns[key], "name") ?? null,
			length: Object.getOwnPropertyDescriptor(api.ns[key], "length") ?? null,
			own: ["name", "length"].filter((name) => Object.hasOwn(api.ns[key], name)),
			listed: Reflect.ownKeys(api.ns[key]).filter((name) => name === "name" || name === "length")
		}).toEqual(expected);
	});
});
