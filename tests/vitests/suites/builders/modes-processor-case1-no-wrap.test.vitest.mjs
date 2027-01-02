/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builders/modes-processor-case1-no-wrap.test.vitest.mjs
 *	@Date: 2026-11-28T00:00:00-08:00 (1795852800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:33-08:00 (1798825413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A folder whose same-named file exports one object of the folder's name (`case1obj/case1obj.mjs`,
 * `export const case1obj = {…}`) puts that object at the folder's slot when the level is populated directly in lazy
 * mode (no wrapper is made), as the default-export case does on the same path.
 *
 * @description
 * `processFiles()` called on a lazy level with `populateDirectly` builds no wrapper. The default-export case then
 * places the module's own value at the slot; the single named object export placed nothing, so the level stayed
 * empty while ownership was recorded for the object's keys.
 *
 * @module tests/vitests/suites/builders/modes-processor-case1-no-wrap
 */
process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeEach } from "vitest";
import path from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS, suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const NOWRAP_CASES = path.join(TEST_DIRS.SMART_FLATTEN, "api_smart_flatten_nowrap_cases");
const FN_FN_FOLDER = path.join(TEST_DIRS.SMART_FLATTEN, "api_smart_flatten_fn_fn_folder");

let api = null;
let restoreDebugOutput;

beforeEach(() => {
	restoreDebugOutput = suppressSlothletDebugOutput();
});

afterEach(async () => {
	restoreDebugOutput?.();
	api = await shutdownTestApi(api);
});

describe("modes-processor: a single named object export of the folder's name, level populated directly", () => {
	it("puts the module's object at the folder's slot", async () => {
		api = await slothlet({ mode: "lazy", runtime: "async", hook: { enabled: false }, base: FN_FN_FOLDER });
		const sl = resolveWrapper(api.calc).____slothlet;
		const root = await sl.processors.loader.scanDirectory(NOWRAP_CASES);
		const dir = root.directories.find((d) => d.name === "case1obj");
		const level = {};

		await sl.builders.modesProcessor.processFiles(
			level,
			dir.children.files,
			{ name: dir.name, path: dir.path, children: dir.children },
			1, // not the root file
			"lazy",
			false, // isRoot
			false, // recursive
			true, // populateDirectly: no wrapper is made
			"" // apiPathPrefix
		);

		const own = await import(pathToFileURL(path.join(NOWRAP_CASES, "case1obj", "case1obj.mjs")).href);
		expect(Object.keys(level)).toEqual(["case1obj"]);
		expect(level.case1obj).toEqual(own.case1obj);
	});
});
