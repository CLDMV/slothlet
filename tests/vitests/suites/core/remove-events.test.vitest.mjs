/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-events.test.vitest.mjs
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
 * @fileoverview The events a removal by module ID emits (#1496, slice 3, layers design section 4): `impl:removed` for a key
 * left with nothing, `impl:changed` naming the module whose value stands now, nothing for a key whose content is the same,
 * and each one after the tree is settled.
 *
 * @description
 * Every row runs with permissions on, eager/async with the allow policy and lazy/live with the deny policy and the owner grant.
 *
 * Rows with `[slice 3]` in the title are red today: the old removal code reports a key whose value another module's value took over
 * as removed, doesn't report the members that left, emits `impl:changed` for a node whose content is the same, and emits before
 * the tree is settled.
 *
 * Expected red on the branch until slice 3 builds its part (plain `it` rows, titled `[slice 3]`):
 * - a key whose value another module's value takes over: `impl:changed` naming it, no `impl:removed` for the key, `impl:removed` for the member that left
 * - a node the same content stands at: no event of its own
 * - a removal of a merge's lost values: no event at all
 * - the events arrive after the tree is settled (a replace's module removed)
 * - the events arrive after the tree is settled (a whole mount removed)
 *
 * @module tests/vitests/suites/core/remove-events
 */

import { describe, it, expect } from "vitest";
import { useFixtures, CONFIGS, boot, addFolder, record } from "../../setup/remove-settle-harness.mjs";

useFixtures("remove-events");

describe.each(CONFIGS)("a removal emits what the tree settled to - $name", ({ config }) => {
	it("a key left with nothing gets impl:removed naming the removed module, and nothing is reported as changed", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			await api.extra.sub.inner;
			const seen = record(api);
			await api.slothlet.api.remove("m1");
			expect(seen.paths("removed")).toEqual(expect.arrayContaining(["extra.leaf", "extra.z", "extra.sub.inner"]));
			expect(seen.paths("changed")).toEqual([]);
			for (const event of seen.events) expect(event.module.startsWith("m1")).toBe(true);
		} finally {
			await shut();
		}
	});

	it("a key whose value another module's value takes over gets impl:changed naming that module, and no impl:removed [slice 3]", async () => {
		const { api, ownership, shut } = await boot(config);
		try {
			const baseModule = String(ownership.getPathHistory("tree.first.cns")[0].moduleID);
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			const seen = record(api);
			await api.slothlet.api.remove("m1");
			const changed = seen.events.filter((event) => event.type === "changed" && event.path === "tree.first.cns");
			expect(changed).toHaveLength(1);
			expect(changed[0].module).toBe(baseModule);
			expect(seen.paths("removed")).not.toContain("tree.first.cns");
			expect(seen.paths("removed")).toContain("tree.first.cns.y1");
		} finally {
			await shut();
		}
	});

	it("a function that the next module's function takes over gets impl:changed naming the next module", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "f1", "m1");
			await addFolder(api, "extra", "f2", "m2", "merge");
			const seen = record(api);
			await api.slothlet.api.remove("m1");
			const changed = seen.events.filter((event) => event.type === "changed" && event.path === "extra.cns");
			expect(changed).toHaveLength(1);
			expect(changed[0].module.startsWith("m2")).toBe(true);
			expect(seen.paths("removed")).not.toContain("extra.cns");
		} finally {
			await shut();
		}
	});

	it("a node the same content stands at after the removal gets no event of its own, only the member that left does [slice 3]", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			const seen = record(api);
			await api.slothlet.api.remove("m1");
			expect(seen.events.filter((event) => event.path === "tree.first.cns")).toEqual([]);
			expect(seen.events.filter((event) => event.path === "tree.first.deep")).toEqual([]);
			expect(seen.paths("removed")).toEqual(["tree.first.cns.y1"]);
			expect(seen.events[0].module.startsWith("m1")).toBe(true);
		} finally {
			await shut();
		}
	});

	it("a removal of a merge's lost values, which changes nothing a key holds, emits no event at all [slice 3]", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			await addFolder(api, "extra", "x2", "m2", "merge");
			const seen = record(api);
			await api.slothlet.api.remove("m2");
			expect(seen.events).toEqual([]);
			expect(await api.extra.leaf()).toBe("l1");
		} finally {
			await shut();
		}
	});

	it("the events arrive after the tree is settled: a subscriber reads the api as the removal left it [slice 3]", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			const seen = record(api, () => [api.tree.first.cns.y1, api.tree.first.cns.y !== undefined, Object.keys(api.tree.first.cns)]);
			await api.slothlet.api.remove("m1");
			expect(seen.events.length).toBeGreaterThan(0);
			for (const read of seen.reads) expect(read).toEqual([undefined, true, ["y"]]);
		} finally {
			await shut();
		}
	});

	it("a subscriber to a removal of a whole mount sees the mount already gone [slice 3]", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			const seen = record(api, () => api.extra);
			await api.slothlet.api.remove("m1");
			expect(seen.events.length).toBeGreaterThan(0);
			for (const read of seen.reads) expect(read).toBeUndefined();
		} finally {
			await shut();
		}
	});
});
