/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/cyclic-export-json.test.vitest.mjs
 *	@Date: 2026-12-29T20:26:01-08:00 (1798604761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T20:27:48-08:00 (1798604868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module export that holds itself serializes like the plain value (#1519).
 *
 * `JSON.stringify(api.data.c)` on a cyclic export must throw the same `TypeError` ("Converting circular structure to
 * JSON") plain JavaScript throws, not overflow the stack while the node rebuilds its snapshot.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_cyclic_export");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a cyclic module export serialized with JSON.stringify (#1519) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("throws the native circular TypeError, not a stack overflow", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
		const node = api.data.c;
		expect(node.self).toBe(node);
		expect(() => JSON.stringify(node)).toThrow(TypeError);
		expect(() => JSON.stringify(node)).toThrow(/circular/i);
	});
});
