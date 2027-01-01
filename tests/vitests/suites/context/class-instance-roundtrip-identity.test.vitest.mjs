/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/class-instance-roundtrip-identity.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:54-08:00 (1798825434)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A class instance one module makes and hands to the class's own file comes back the same object (#1121).
 *
 * @description
 * A maker module constructs an instance through the class its own file exports (`await new self.victim.v.Account()`,
 * awaited because a lazy node's `new` answers once its module has loaded), hands it to that file's `echo`, and `echo`
 * returns it as it was handed. Plain JavaScript gives back the same object: `back === x`. The async runtime's
 * class-instance context wrapper (#328) wrapped the instance again on the way back instead of handing out the value
 * the caller already held, so `back === x` was false with the permission system off in the async runtime (eager and
 * lazy) and with the system on in `"fast"` attribution under a grant, in every mode on both runtimes — for a module
 * caller and for the host alike. This suite pins the plain-JS answer in every configuration where plain JavaScript
 * gives back the same object, and pins the contrast: an instance the caller did NOT hand in still comes back wrapped,
 * its methods running as their creator, as the #328 suite pins for an async factory's instance.
 *
 * The failing-first coverage is the async runtime's. In the live runtime every case here already passed before the
 * fix — a call's wrap branch is not reached, because a module call's instance comes back raw earlier and the waiting
 * path reinstates a caller — so the live legs are covered as still passing, and the live-runtime change the fix makes
 * is defensive (see the comment at `context-live`'s `#wrapClassInstanceResult`).
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_1121;

/** The sibling module an Account's `ping` reaches through `self` when its context runs. */
const OTHER = {
	exports: {
		/**
		 * @returns {string} A fixed marker so the caller can assert the cross-module reach.
		 */
		pong() {
			return "pong";
		}
	}
};

/** The rules granting the maker its round trip, under a default-deny policy. */
const MAKER_ROUND_TRIP = [
	{ caller: "maker.**", target: "victim.**", effect: "allow" },
	// The maker's carried instance runs its `ping` as its creator (the victim's class), reaching `other`.
	{ caller: "victim.**", target: "other.**", effect: "allow" }
];

/**
 * Boot an instance and mount the sibling the contrast's `ping` reaches.
 * @param {object} config - The matrix config.
 * @param {Array<{caller: string, target: string, effect: string}>} [rules] - Permission rules, when the system is on.
 * @returns {Promise<object>} The api.
 */
async function boot(config, rules) {
	const api = await slothlet({
		base: BASE,
		...config,
		...(rules ? { silent: true, permissions: { policy: "deny", rules, caller: { attribution: "fast" } } } : {})
	});
	await api.slothlet.api.add("other", OTHER);
	return api;
}

describe.each(getMatrixConfigs())("Context > class instance round-trip identity (#1121) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("an instance handed to the class's own file and returned as is comes back the same object", async () => {
		api = await boot(config);
		expect(await api.maker.m.roundTrip()).toBe(true);
	});

	it("an instance the host hands to the class's own file comes back the same object", async () => {
		api = await boot(config);
		const x = await new api.victim.v.Account();
		expect(await api.victim.v.echo(x)).toBe(x);
	});

	it("an instance the caller did not hand in still comes back with context-preserving methods", async () => {
		api = await boot(config);
		const made = await api.maker.m.carry();
		expect(await made.ping()).toBe("pong");
		expect(made instanceof api.victim.v.Account).toBe(true);
		// Each call makes its own instance: what the maker carries back is not a value an earlier call returned.
		expect(await api.maker.m.carry()).not.toBe(made);
	});
});

describe.each(getMatrixConfigs())(
	"Context > class instance round-trip identity, fast attribution under a grant (#1121) > $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		it("an instance handed to the class's own file and returned as is comes back the same object under a grant", async () => {
			api = await boot(config, MAKER_ROUND_TRIP);
			expect(await api.maker.m.roundTrip()).toBe(true);
		});

		it("an instance the host hands to the class's own file comes back the same object under a grant", async () => {
			api = await boot(config, MAKER_ROUND_TRIP);
			const x = await new api.victim.v.Account();
			expect(await api.victim.v.echo(x)).toBe(x);
		});

		it("an instance the caller did not hand in still comes back with context-preserving methods under a grant", async () => {
			api = await boot(config, MAKER_ROUND_TRIP);
			const made = await api.maker.m.carry();
			expect(await made.ping()).toBe("pong");
			expect(made instanceof api.victim.v.Account).toBe(true);
			// Each call makes its own instance: what the maker carries back is not a value an earlier call returned.
			expect(await api.maker.m.carry()).not.toBe(made);
		});
	}
);
