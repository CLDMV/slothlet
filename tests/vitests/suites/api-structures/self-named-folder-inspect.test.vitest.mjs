/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/self-named-folder-inspect.test.vitest.mjs
 *	@Date: 2026-12-09T17:45:05-08:00 (1796867105)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T20:35:14-08:00 (1796877314)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-named folder that is its own member is inspected as circular, not to the stack (#1275).
 * @description
 * `ns/e/e.mjs` exports `helper` and `default helper`, and the folder composes the file as itself, so the folder
 * reads as its own member; `ns/e/other.mjs` stands beside it. `util.inspect(api, { depth: null })` — with and
 * without colors — returns, shows the cycle, and stays small: the render used to restart `util.inspect` per node,
 * whose seen-set never carries, and a node that is its own member recursed one per level until the stack ran out.
 * @module tests/vitests/suites/api-structures/self-named-folder-inspect
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import util from "node:util";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_self_named_folder_inspect");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a self-named folder that is its own member — $mode, $runtime", ({ mode, runtime }) => {
	it("util.inspect returns and shows the cycle at unlimited depth, with and without colors", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		// A lazy folder lists its members before the api is inspected: the listing is what hands the render the member.
		if (mode === "lazy") {
			expect(Object.keys(api.ns)).toContain("e");
			await api.ns.e;
		}
		const plain = util.inspect(api, { depth: null });
		const colored = util.inspect(api, { depth: null, colors: true });
		expect(plain).toContain("[Circular");
		expect(colored).toContain("[Circular");
		// A render that never finds the cycle runs to the stack instead; bounded output fails fast when it does.
		expect(plain.length).toBeLessThan(50000);
		expect(colored.length).toBeLessThan(50000);
	});
});
