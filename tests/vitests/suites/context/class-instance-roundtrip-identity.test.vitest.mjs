/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/class-instance-roundtrip-identity.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T22:00:33-08:00 (1796536833)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance one module makes and hands to the class's own file comes back the same object (#1121).
 *
 * @description
 * A maker module constructs an instance through the class its own file exports (`await new self.victim.v.Account()`,
 * awaited because a lazy node's `new` answers once its module has loaded), hands it to that file's `echo`, and `echo`
 * returns it as it was handed. Plain JavaScript gives back the same object: `back === x`. The async runtime's
 * class-instance context wrapper (#328) wrapped the instance again on the way back instead of handing out the value
 * the caller already held, so `back === x` was false with the permission system off in the async runtime (eager and
 * lazy) and with the system on in `"fast"` attribution under a grant, in every mode on both runtimes. This suite pins
 * the plain-JS answer in every configuration where plain JavaScript gives back the same object.
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_1121;

/** The rules granting the maker its round trip, under a default-deny policy. */
const MAKER_ROUND_TRIP = [{ caller: "maker.**", target: "victim.**", effect: "allow" }];

describe.each(getMatrixConfigs())("Context > class instance round-trip identity (#1121) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("an instance handed to the class's own file and returned as is comes back the same object", async () => {
		api = await slothlet({ ...config, base: BASE });
		expect(await api.maker.m.roundTrip()).toBe(true);
	});
});

describe.each(getMatrixConfigs())(
	"Context > class instance round-trip identity, fast attribution under a grant (#1121) > $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		it("an instance handed to the class's own file and returned as is comes back the same object under a grant", async () => {
			api = await slothlet({
				...config,
				base: BASE,
				silent: true,
				permissions: { policy: "deny", rules: MAKER_ROUND_TRIP, caller: { attribution: "fast" } }
			});
			expect(await api.maker.m.roundTrip()).toBe(true);
		});
	}
);
