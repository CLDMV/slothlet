/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/unified-wrapper-lazy-shell-source.test.vitest.mjs
 *	@Date: 2026-11-30T05:59:55-08:00 (1796047195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:53:23-08:00 (1798581203)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A lazy node's stand-in, kept from before the node loaded, never reads as module source.
 * @description
 * Before it loads, a lazy node is a function stand-in. Once the node has loaded as an object, the stand-in a caller kept
 * has no function behind it: `Function.prototype.toString` gives the language's native form for it, not any source.
 * The module record count of an object slothlet never built for is 0.
 * @module tests/vitests/suites/unified-wrapper/unified-wrapper-lazy-shell-source
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { moduleMakerCount } from "#handlers/unified-wrapper";

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe("lazy stand-in source", () => {
	it("a stand-in kept from before the node loaded as an object reads as native code", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_lazy_shell_source/api"), mode: "lazy", silent: true });
		const shell = api.obj;
		expect(typeof shell).toBe("function");
		await shell;
		expect(typeof api.obj).toBe("object");
		expect(Function.prototype.toString.call(shell)).toMatch(/^function \w*\s*\(\) \{\s*\[native code\]\s*\}$/);
	});

	it("an object slothlet never built for holds no module records", () => {
		expect(moduleMakerCount({})).toBe(0);
	});
});
