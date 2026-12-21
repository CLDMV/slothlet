/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-closed-members.test.vitest.mjs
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
 * @fileoverview What a removal leaves alone on a node: a member the host defined as not configurable keeps its place and
 * value, and a frozen or non-extensible object is left as it is (#1496, slice 3, layers step 3 section 2).
 *
 * @description
 * A removal changes a key by deleting and redefining it. Plain JavaScript can't delete a non-configurable member, and a
 * frozen or non-extensible object takes no new member, so the removal changes only the keys it can.
 *
 * Every row runs with permissions on, eager/async with the allow policy and lazy/live with the deny policy and the owner grant.
 *
 *
 * Expected red on the branch until slice 3 builds its part (plain `it` rows, titled `[slice 3]`):
 * - a member made not configurable over a removed module's member keeps the host's value (the removal throws `Cannot delete property` today)
 *
 * @module tests/vitests/suites/core/remove-closed-members
 */

import { describe, it, expect } from "vitest";
import { useFixtures, CONFIGS, boot, addFolder } from "../../setup/remove-settle-harness.mjs";

useFixtures("remove-closed-members");

describe.each(CONFIGS)("a removal leaves a closed member and a closed object as they are - $name", ({ config }) => {
	it("a member the host defined as not configurable keeps its place and its value", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			Object.defineProperty(api.tree.first.cns, "k", { value: 1, writable: false, enumerable: true, configurable: false });
			await api.slothlet.api.remove("m1");
			expect(Object.getOwnPropertyDescriptor(api.tree.first.cns, "k")).toEqual({
				value: 1,
				writable: false,
				enumerable: true,
				configurable: false
			});
			expect(api.tree.first.cns.y1).toBeUndefined();
			expect(Object.keys(api.tree.first.cns)).toEqual(["y", "k"]);
		} finally {
			await shut();
		}
	});

	it("a member made not configurable over a removed module's member keeps the host's value [slice 3]", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			Object.defineProperty(api.tree.first.cns, "y1", { value: 5, writable: false, enumerable: true, configurable: false });
			await api.slothlet.api.remove("m1");
			expect(Object.getOwnPropertyDescriptor(api.tree.first.cns, "y1")).toEqual({
				value: 5,
				writable: false,
				enumerable: true,
				configurable: false
			});
		} finally {
			await shut();
		}
	});

	it("a frozen object the host wrote on the node stays frozen, with its member", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			api.tree.first.cns.data = Object.freeze({ n: 1 });
			await api.slothlet.api.remove("m1");
			expect(Object.isFrozen(api.tree.first.cns.data)).toBe(true);
			expect(api.tree.first.cns.data.n).toBe(1);
			expect(Object.keys(api.tree.first.cns.data)).toEqual(["n"]);
			expect(api.tree.first.cns.y1).toBeUndefined();
		} finally {
			await shut();
		}
	});

	it("an object the host made non-extensible stays non-extensible, with its members", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			api.tree.first.cns.data = Object.preventExtensions({ n: 1, o: 2 });
			await api.slothlet.api.remove("m1");
			expect(Object.isExtensible(api.tree.first.cns.data)).toBe(false);
			expect(Object.keys(api.tree.first.cns.data)).toEqual(["n", "o"]);
			expect(api.tree.first.cns.y1).toBeUndefined();
		} finally {
			await shut();
		}
	});

	it("a frozen object the host wrote over the node's own key goes with the node it was written on", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			api.tree.first.cns.y1 = Object.freeze({ n: 1 });
			await api.slothlet.api.remove("m1");
			expect(await api.tree.first.cns()).toBe("cns");
			expect(api.tree.first.cns.y1).toBeUndefined();
		} finally {
			await shut();
		}
	});
});
