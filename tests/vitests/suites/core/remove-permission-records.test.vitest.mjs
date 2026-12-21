/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-permission-records.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The records `#ownsAt` and the permission manager read after a removal (#1496, slice 3, layers design section 4):
 * `shadowedBy` and `isMergeLoss` on the entries of a path say what the fold of the remaining layers says.
 *
 * @description
 * An entry a merge flagged a loss, or a replace shadowed, holds a value that isn't live at the path and governs nothing
 * (`ApiManager#ownsAt`, `PermissionManager#climbedOwner`). After a removal the entries still on the path carry the flags the
 * fold of the layers left, and the removed module's entries are not there at all.
 *
 * Every row runs with permissions on, eager/async with the allow policy and lazy/live with the deny policy and the owner grant.
 *
 *
 * Expected red on the branch until slice 3 builds its part (plain `it` rows, titled `[slice 3]`):
 * - a function that lost a merge holds the call when the module that won is removed (`isMergeLoss` stays true on its entry)
 * - no entry of the removed module is left, and the other module's entries carry no flag (the same stale `isMergeLoss`)
 *
 * @module tests/vitests/suites/core/remove-permission-records
 */

import { describe, it, expect } from "vitest";
import { useFixtures, CONFIGS, boot, addFolder } from "../../setup/remove-settle-harness.mjs";

useFixtures("remove-permission-records");

/**
 * The entries of a path as `[moduleID prefix, isMergeLoss, shadowed]`, oldest first.
 * @param {object} ownership - The ownership manager.
 * @param {string} at - The api path.
 * @returns {Array<[string, boolean, boolean]>} The entries.
 */
function flags(ownership, at) {
	return ownership
		.getPathHistory(at)
		.map((entry) => [String(entry.moduleID).split("__")[0], entry.isMergeLoss === true, entry.shadowedBy !== undefined]);
}

describe.each(CONFIGS)("a removal leaves the flags the remaining layers give - $name", ({ config }) => {
	it("a function that lost a merge holds the call when the module that won is removed [slice 3]", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "f1", "m1");
			await addFolder(api, "extra", "f2", "m2", "merge");
			expect(flags(ownership, "extra.cns")).toEqual([
				["m1", false, false],
				["m2", true, false]
			]);
			await api.slothlet.api.remove("m1");
			expect(flags(ownership, "extra.cns")).toEqual([["m2", false, false]]);
			expect(ownership.getCurrentOwner("extra.cns").moduleID.startsWith("m2")).toBe(true);
			expect(await api.extra.cns()).toBe("f2");
		} finally {
			await shut();
		}
	});

	it("removing the module that lost the merge leaves the winner's flags as they were", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "f1", "m1");
			await addFolder(api, "extra", "f2", "m2", "merge");
			await api.slothlet.api.remove("m2");
			expect(flags(ownership, "extra.cns")).toEqual([["m1", false, false]]);
			expect(await api.extra.cns()).toBe("f1");
		} finally {
			await shut();
		}
	});

	it("an entry a replace shadowed is live again, with no shadowedBy, when the module that replaced it is removed", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			const baseModule = String(ownership.getPathHistory("tree.first.cns")[0].moduleID);
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			const during = ownership.getPathHistory("tree.first.cns");
			expect(during.some((entry) => String(entry.moduleID).startsWith("m1"))).toBe(true);
			expect(during.some((entry) => entry.shadowedBy !== undefined)).toBe(true);
			await api.slothlet.api.remove("m1");
			const after = ownership.getPathHistory("tree.first.cns");
			expect(after.map((entry) => String(entry.moduleID))).toEqual([baseModule]);
			expect(after[0].isMergeLoss).toBe(false);
			expect(after[0].shadowedBy).toBeUndefined();
			expect(ownership.getCurrentOwner("tree.first.cns").moduleID).toBe(baseModule);
		} finally {
			await shut();
		}
	});

	it("the members of a namespace a function replaced are live again, with no shadowedBy, when the function's module is removed", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "e1", "m1");
			await addFolder(api, "extra", "f2", "m2", "replace");
			expect(await api.extra.cns()).toBe("f2");
			await api.slothlet.api.remove("m2");
			expect(flags(ownership, "extra.cns")).toEqual([["m1", false, false]]);
			expect(flags(ownership, "extra.cns.e1")).toEqual([["m1", false, false]]);
			expect(await api.extra.cns.e1()).toBe("e1");
		} finally {
			await shut();
		}
	});

	it("no entry of the removed module is left on any path it brought, and the other module's entries carry no flag [slice 3]", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			await addFolder(api, "extra", "x2", "m2", "merge");
			await api.slothlet.api.remove("m1");
			for (const at of ["extra", "extra.leaf", "extra.z", "extra.sub", "extra.sub.inner"]) {
				const entries = flags(ownership, at);
				for (const entry of entries) expect(entry).toEqual(["m2", false, false]);
			}
			expect(await api.extra.leaf()).toBe("l2");
		} finally {
			await shut();
		}
	});
});
