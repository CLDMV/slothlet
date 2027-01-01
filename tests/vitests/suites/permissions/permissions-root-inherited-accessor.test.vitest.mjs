/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-inherited-accessor.test.vitest.mjs
 *	@Date: 2026-12-30T13:05:00-08:00 (1798664700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:27-08:00 (1798825587)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor the api root inherits from a prototype the host gives it is held to the reader's rules
 * before its getter runs (#1662), as an accessor the root holds itself is (#1484): a module a deny on the member's
 * path refuses is refused before the getter runs, so the getter runs no time for it. A module the rules allow reads
 * what the getter answers, through the inherited view the root hands out.
 *
 * @description
 * Fixture `api_test_1662_root_inherited_accessor`: the base folder is a function root (`root-fn`) or an object root
 * (`root-obj`); `m` is added as a module. The host gives the api root a prototype holding `get x()` — the getter
 * counts its runs — and defines `get own()` on the root itself, counted the same way. Under a deny on `x` and `own`
 * for the module, both reads are refused with the getter run no time; without the deny, both read what their getters
 * answer. Eager and lazy, async and live, both root kinds.
 * @module tests/vitests/suites/permissions/permissions-root-inherited-accessor
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = resolve("api_tests/api_test_1662_root_inherited_accessor");

const matrix = ["root-fn", "root-obj"].flatMap((root) =>
	["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ root, mode, runtime })))
);

const DENIED = { threw: "PERMISSION_DENIED" };

describe.each(matrix)("an accessor the api root inherits > $root / $mode / $runtime", ({ root, mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	const build = async (rules) => {
		api = await slothlet({
			base: join(FIXTURE, root),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", rules }
		});
		await api.slothlet.api.add("m", join(FIXTURE, "m"), { id: "m" });
		await api.m;
		return api;
	};

	it("refuses a denied reader before the inherited getter runs, as an own accessor is", async () => {
		await build([
			{ caller: "m.**", target: "x", effect: "deny" },
			{ caller: "m.**", target: "own", effect: "deny" }
		]);
		let inheritedCalls = 0;
		let ownCalls = 0;
		Object.setPrototypeOf(api, {
			get x() {
				inheritedCalls++;
				return 1;
			}
		});
		Object.defineProperty(api, "own", {
			get() {
				ownCalls++;
				return 2;
			},
			configurable: true
		});
		expect(await api.m.readX()).toEqual(DENIED);
		expect(inheritedCalls).toBe(0);
		expect(await api.m.readOwn()).toEqual(DENIED);
		expect(ownCalls).toBe(0);
	});

	it("gives a reader the rules allow what the getters answer, inherited and own alike", async () => {
		await build([]);
		let inheritedCalls = 0;
		let ownCalls = 0;
		Object.setPrototypeOf(api, {
			get x() {
				inheritedCalls++;
				return 1;
			}
		});
		Object.defineProperty(api, "own", {
			get() {
				ownCalls++;
				return 2;
			},
			configurable: true
		});
		expect(await api.m.readX()).toBe(1);
		expect(inheritedCalls).toBe(1);
		expect(await api.m.readOwn()).toBe(2);
		expect(ownCalls).toBe(1);
	});
});
