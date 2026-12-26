/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/shared-function-per-instance.test.vitest.mjs
 *	@Date: 2026-12-20T02:52:55-08:00 (1797763975)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:27-08:00 (1797784767)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two instances whose modules share one object holding a function (#1791): each instance's rules hold
 * for its own code whatever the other instance read, in either order, while the other is alive and after it shuts
 * down, for a data member and a getter answering the same kind of object alike (#1469).
 * @module tests/vitests/suites/permissions/shared-function-per-instance
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_answer_twin");

/**
 * Load the base, `ns` and `user`.
 * @param {object} config - The matrix configuration.
 * @param {object} [permissions={}] - The permission settings.
 * @returns {Promise<object>} The composed api.
 */
async function load(config, permissions = {}) {
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
	await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
	await api.user.reset();
	return api;
}

/**
 * Permission settings denying `user` a target.
 * @param {string} target - The target.
 * @returns {object} The settings.
 */
const deny = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] });

const DENIED = { error: "PERMISSION_DENIED" };
const ALL_DENIED = { raw: DENIED, callback: DENIED, api: DENIED };
const ALL_CALLED = { raw: { value: "called" }, callback: { value: "called" }, api: { value: "called" } };

/** The two twins: the data member holding the shared object and the getter answering it. */
const TWINS = [
	["the data member", "d"],
	["the getter", "n"]
];

/** The denies the rows put on the instance that has rules. */
const DENIES = [
	["a deny on the function's path", (key) => `ns.${key}sh.fn`],
	["a deny on everything below the member", (key) => `ns.${key}sh.**`]
];

/** The other instance: no permissions at all, or the system on with no rules. */
const OTHERS = [
	["permissions off", {}],
	["permissions on with no rules", { mode: "on", policy: "allow", rules: [] }]
];

describe.each(getMatrixConfigs({}))("a function two instances share > Config: $name", ({ config }) => {
	const open = [];

	afterEach(async () => {
		for (const api of open.splice(0)) await api.shutdown();
	});

	for (const [twinLabel, key] of TWINS) {
		for (const [denyLabel, forKey] of DENIES) {
			for (const [otherLabel, otherPermissions] of OTHERS) {
				for (const denyingFirst of [true, false]) {
					const order = denyingFirst ? "the instance with the deny reads first" : "the other instance reads first";
					it(`through ${twinLabel}, ${denyLabel} holds when ${order}, the other under ${otherLabel}, before and after it shuts down`, async () => {
						let denying;
						let other;
						if (denyingFirst) {
							denying = await load(config, deny(forKey(key)));
							open.push(denying);
							expect(await denying.user.touchShared(key)).toEqual({ value: "object" });
							other = await load(config, otherPermissions);
							open.push(other);
							expect(await other.user.touchShared(key)).toEqual({ value: "object" });
						} else {
							other = await load(config, otherPermissions);
							open.push(other);
							expect(await other.user.touchShared(key)).toEqual({ value: "object" });
							denying = await load(config, deny(forKey(key)));
							open.push(denying);
							expect(await denying.user.touchShared(key)).toEqual({ value: "object" });
						}
						expect(await denying.user.callShared(key)).toEqual(ALL_DENIED);
						expect(await other.user.callShared(key)).toEqual(ALL_CALLED);
						expect(await denying.user.callShared(key)).toEqual(ALL_DENIED);
						await other.shutdown();
						open.splice(open.indexOf(other), 1);
						expect(await denying.user.callShared(key)).toEqual(ALL_DENIED);
					});
				}
			}
		}
	}

	for (const [twinLabel, key] of TWINS) {
		it(`through ${twinLabel}, the other instance's code still calls the function after the instance with the deny shuts down`, async () => {
			const denying = await load(config, deny(`ns.${key}sh.**`));
			open.push(denying);
			await denying.user.touchShared(key);
			const other = await load(config, { mode: "on", policy: "allow", rules: [] });
			open.push(other);
			await other.user.touchShared(key);
			expect(await denying.user.callShared(key)).toEqual(ALL_DENIED);
			await denying.shutdown();
			open.splice(open.indexOf(denying), 1);
			expect(await other.user.callShared(key)).toEqual(ALL_CALLED);
		});
	}
});
