/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/isolation/internal-claim-script-name.test.vitest.mjs
 *	@Date: 2026-12-30T22:38:19+00:00 (1798670299)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T22:38:19+00:00 (1798670299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The shared state's `claim` reads the caller's script, not just the file's name the frame carries.
 *
 * @description
 * The shared state the copies of slothlet keep on the global object takes a claim, a copy root and the self-importer
 * notes only from slothlet's own code, told by the caller's frame on the stack. A frame that names a file of
 * slothlet's passes that check by its path whatever code runs in it: code compiled under a slothlet file's name
 * (`vm.runInThisContext` with the file as its `filename`) claimed an instance ID and got the handle that loads files
 * as the instance's code. The check reads the caller's script against the hashes the build holds for the file it
 * names (the pinned comparison of frame identity, #1756), so such a frame answers as the foreign code it is.
 *
 * Run in this process (vitest's runner) and in a child process under Node's own loader alone: under the runner the
 * source of slothlet's own is transformed and the comparison stands down (see `frameworkSourceTransformed`), so the
 * caller's script is read only under the loader that runs slothlet's files as the build wrote them.
 * @module tests/vitests/suites/isolation/internal-claim-script-name
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.resolve(HERE, "../../../../api_tests/api_test_1923_claim/probe.mjs");
const BASE = path.resolve(HERE, "../../../../api_tests/api_test_1923_claim/base");

describe("Isolation > the shared state's claim > a caller compiled under a slothlet file's name", () => {
	it("refuses the claim under Node's own loader, where the caller's script is read as what it is", () => {
		const conditions = process.execArgv.filter((arg) => arg.startsWith("--conditions="));
		const result = spawnSync(process.execPath, [...conditions, PROBE], { encoding: "utf8", timeout: 240000 });
		expect(result.stderr).toBe("");
		const out = JSON.parse(result.stdout);
		// The child runs slothlet's files as the build wrote them, so the comparison is not stood down and the rows
		// below read the caller's script. A runner that transformed the source would answer every frame by its path,
		// and these rows would say nothing.
		expect(out.transformed).toBe(false);
		expect(out.ping).toBe(1);
		expect(out.foreign).toBe(null);
		expect(out.slothletName).toBe(null);
		expect(out.siblingName).toBe(null);
	});

	it("refuses a claim from this file, whose own name is no file of slothlet's", async () => {
		const api = await slothlet({ base: BASE, mode: "eager", runtime: "live", silent: true });
		const state = globalThis[Symbol.for("@cldmv/slothlet.instanceImports")];
		let outcome;
		try {
			outcome = state.claim("slothlet_1923_testfile");
		} catch (error) {
			outcome = error;
		}
		expect(outcome).toBe(null);
		await api.slothlet.shutdown?.();
	});
});
