/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-kept-lazy.test.vitest.mjs
 *	@Date: 2026-12-20T16:53:49-08:00 (1797814429)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:26:34-08:00 (1797816394)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference to a lazy node a module keeps before the node loads is held to what the node is once it
 * has: closing a function leaf the module kept from `self` is refused — `API_STRUCTURE_CLOSE_REFUSED` — as closing the
 * node itself is, and leaves nothing half closed (the node stays extensible, callable, and takes writes).
 * @module tests/vitests/suites/proxies/api-structure-close-kept-lazy
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_kept_close");
const RUNTIMES = ["async", "live"];
const CLOSINGS = [
	["Object.freeze", Object.freeze],
	["Object.seal", Object.seal],
	["Object.preventExtensions", Object.preventExtensions],
	["Reflect.preventExtensions", Reflect.preventExtensions]
];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";

describe.each(RUNTIMES)("a kept reference to a lazy node (lazy, $runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each(CLOSINGS)("%s of a kept function leaf is refused, and nothing is left half closed", async (_name, close) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.closer.keepTarget("leaf");
		await api.instf;
		expect(await api.closer.closeKept(close.name)).toBe(REFUSED);
		expect(Object.isExtensible(api.instf.other)).toBe(true);
		expect(await api.instf.other()).toBe("other");
		api.instf.other.kept = 1;
		expect(api.instf.other.kept).toBe(1);
	});

	it("a direct close of the same leaf is refused the same way", async () => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.closer.keepTarget("leaf");
		await api.instf;
		expect(await api.closer.closeDirect("freeze", "leaf")).toBe(REFUSED);
		expect(Object.isExtensible(api.instf.other)).toBe(true);
	});
});
