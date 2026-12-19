/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-borrow-seam-errors.test.vitest.mjs
 *	@Date: 2026-12-11T18:20:07-08:00 (1797042007)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:20:07-08:00 (1797042007)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The tree-borrow seam (#936, stage 1a) refuses a misuse with a coded SlothletError, never a bare Error.
 *
 * @description
 * With the internal switch on, a run that has no tree of its own yet is refused with `INTERNAL_RUN_TREE_NOT_OWN`, and a
 * key that holds no api node is refused with `INVALID_ARGUMENT` naming the key. Each row runs in eager and lazy mode
 * under the async and live runtimes.
 * @module tests/vitests/suites/run/run-borrow-seam-errors
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";

const FIXTURE = path.resolve("api_tests", "api_test_936_borrow");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

/**
 * Run a callback inside a run of a fresh instance with the switch on, and return what it threw.
 * @param {{mode: string, runtime: string}} cfg - The instance's mode and runtime.
 * @param {(api: object, view: object) => Promise<void>} body - The run's callback.
 * @returns {Promise<any>} The error the callback threw, or `null`.
 */
async function refusal(cfg, body) {
	const before = setTreeBorrow(true);
	const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
	try {
		let refused = null;
		await api.slothlet.context.run.self({}, async (view) => {
			try {
				await body(api, view);
			} catch (error) {
				refused = error;
			}
		});
		return refused;
	} finally {
		await api.shutdown();
		setTreeBorrow(before);
	}
}

describe("the tree-borrow seam refuses a misuse with a coded error (#936)", () => {
	for (const cfg of CONFIGS) {
		it(`${cfg.mode}/${cfg.runtime}: a run with no tree of its own is refused with INTERNAL_RUN_TREE_NOT_OWN`, async () => {
			const refused = await refusal(cfg, async (_api, view) => {
				borrowKeys(view, ["data"]);
			});
			expect(refused?.name).toBe("SlothletError");
			expect(refused?.code).toBe("INTERNAL_RUN_TREE_NOT_OWN");
		});

		it(`${cfg.mode}/${cfg.runtime}: a key that holds no api node is refused with INVALID_ARGUMENT naming it`, async () => {
			const refused = await refusal(cfg, async (api, view) => {
				await api.slothlet.api.add("extra", EXTRA);
				borrowKeys(view, ["missingKey"]);
			});
			expect(refused?.name).toBe("SlothletError");
			expect(refused?.code).toBe("INVALID_ARGUMENT");
			expect(String(refused?.message)).toContain("missingKey");
		});
	}
});
