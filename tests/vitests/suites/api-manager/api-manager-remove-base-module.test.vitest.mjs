/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-remove-base-module.test.vitest.mjs
 *	@Date: 2026-06-21T00:00:00+00:00 (1782000000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:21-08:00 (1798825401)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression: removing a base/core module by its moduleID must not crash on the
 * OwnershipManager's "." endpoint. The moduleID-removal path in removeApiComponent fed the recorded
 * mount endpoint straight into normalizeApiPath(); for a base module that endpoint is ".", which
 * splits to empty segments and threw API_PATH_INVALID. "." must be treated as the
 * root so the longest-common-prefix fallback derives the real mount root instead of crashing.
 *
 * @module tests/vitests/suites/api-manager/api-manager-remove-base-module
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { instanceOf as getSlInstance } from "../../setup/instance-of.mjs";

describe('api-manager — remove a base module by moduleID ("." endpoint)', () => {
	let api;
	afterEach(async () => {
		try {
			if (api?.shutdown) await api.shutdown();
		} catch {
			/* base-module removal can leave the api partial; ignore shutdown errors in teardown */
		}
		api = null;
	});

	it('does not crash on the base module\'s "." endpoint (no API_PATH_INVALID)', async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode: "eager", diagnostics: true, silent: true });
		const sl = getSlInstance(api);

		// OwnershipManager records the boot-time base module with endpoint "." (slothlet.mjs).
		const baseModuleId = [...sl.handlers.ownership.moduleEndpoints].find(([, endpoint]) => endpoint === ".")?.[0];
		expect(baseModuleId, 'a base module registered with the "." endpoint should exist').toBeTruthy();

		// Before the fix, removeApiComponent fed "." straight into normalizeApiPath(), which splits to
		// empty segments and rejected with API_PATH_INVALID.
		let caught = null;
		try {
			await api.slothlet.api.remove(baseModuleId);
		} catch (err) {
			caught = err;
		}
		expect(caught, caught && `unexpected throw: ${caught.code ?? ""} ${caught.message ?? caught}`).toBeNull();
	});
});
