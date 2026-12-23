/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-option-parity.test.vitest.mjs
 *	@Date: 2026-12-12T14:34:53-08:00 (1797114893)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:34:53-08:00 (1797114893)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview With `api.mutations.freeze: true` every way of closing api structure answers as `origin/next` did before closing was
 * refused. `api_tests/api_test_structure_close_option/table.mjs` holds the table (the root, folders, a file with several exports, a
 * callable folder, folders and nodes not loaded yet, through the host, `self`, a kept `self`, and full and partial runs); its
 * answers were recorded by running `record.mjs` from the same folder on `origin/next` (ec6a7ab3b, before the refusal) and are kept in
 * `next-answers.json`. The same table with the option off differs from them.
 * @module tests/vitests/suites/proxies/api-structure-close-option-parity
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { runTable } from "../../../../api_tests/api_test_structure_close_option/table.mjs";

const RECORDED = JSON.parse(readFileSync(resolve("api_tests/api_test_structure_close_option/next-answers.json"), "utf8"));
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const LONG = 300000;

describe.each(CONFIGS)("closings with the option on answer as origin/next did ($mode, $runtime)", ({ mode, runtime }) => {
	it("every row of the table", { timeout: LONG }, async () => {
		const answers = await runTable(slothlet, { mode, runtime, extra: { api: { mutations: { freeze: true } } } });
		expect(Object.keys(answers).length).toBeGreaterThan(250);
		expect(answers).toEqual(RECORDED[`${mode}-${runtime}`]);
	});

	it("the same table with the option off answers differently (the table sees the refusal)", { timeout: LONG }, async () => {
		const answers = await runTable(slothlet, { mode, runtime });
		const recorded = RECORDED[`${mode}-${runtime}`];
		const refused = Object.keys(recorded).filter((row) => JSON.stringify(answers[row]) !== JSON.stringify(recorded[row]));
		expect(refused.length).toBeGreaterThan(50);
		expect(answers["host loaded | root | freeze"].answer).toBe("API_STRUCTURE_CLOSE_REFUSED");
		expect(recorded["host loaded | root | freeze"].answer).toBe("ok");
	});
});
