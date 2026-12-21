/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-retire.test.vitest.mjs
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
 * @fileoverview What removing a module by its ID does to the nodes it took off the api (#1496, slice 3): a node that is off
 * the tree is dead, a node another module still holds is not, and a fresh add brings a path back.
 *
 * @description
 * A removed module's node, and a function taken from it earlier, answer nothing once the module is removed (the delete
 * ruling: "a held reference to the deleted node goes dead, and so do functions taken from it earlier, as after remove()"),
 * with the exception the ruling keeps: a reference to a node another module still holds, or to a node that comes back
 * because the module that hid it left, keeps working while its own module is loaded.
 *
 * All of these rows hold on the branch today. They guard what slice 3's retire step must keep: a node that is off the tree stays
 * dead, a node another module holds stays alive.
 *
 * Every row runs with permissions on, eager/async with the allow policy and lazy/live with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/remove-retire
 */

import { describe, it, expect } from "vitest";
import { useFixtures, CONFIGS, boot, addFolder, answer } from "../../setup/remove-settle-harness.mjs";

useFixtures("remove-retire");

describe.each(CONFIGS)("a removed module's nodes are dead, another module's are not - $name", ({ config }) => {
	it("a module's own node and its functions are gone from the api and dead in a held reference", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			await api.extra.sub;
			const leaf = api.extra.leaf;
			const inner = api.extra.sub.inner;
			expect(await leaf()).toBe("l1");
			expect(await inner()).toBe("i1");
			await api.slothlet.api.remove("m1");
			expect(api.extra).toBeUndefined();
			expect(await answer(() => leaf())).toBe("throws");
			expect(await answer(() => inner())).toBe("throws");
		} finally {
			await shut();
		}
	});

	it("a base node a replace hid answers again, and a reference held to it from before keeps working", async () => {
		const { api, shut } = await boot(config);
		try {
			const base = api.tree.first.cns;
			expect(await base()).toBe("cns");
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			expect(await api.tree.first.cns()).toBe("m1");
			await api.slothlet.api.remove("m1");
			expect(await api.tree.first.cns()).toBe("cns");
			expect(await base()).toBe("cns");
			expect(await base.y()).toBe("cy");
		} finally {
			await shut();
		}
	});

	it("the members a replace's module brought are dead in a held reference after the removal, and the base's node answers", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "replace");
			const y1 = api.tree.first.cns.y1;
			expect(await api.tree.first.cns()).toBe("m1");
			expect(await y1()).toBe("y1");
			await api.slothlet.api.remove("m1");
			expect(await api.tree.first.cns()).toBe("cns");
			expect(await answer(() => y1())).toBe("throws");
			expect(api.tree.first.cns.y1).toBeUndefined();
		} finally {
			await shut();
		}
	});

	it("a node two modules built stays on the api while the second holds it, and the first's functions are dead", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "e1", "m1");
			await addFolder(api, "extra", "e2", "m2", "merge");
			const node = api.extra.cns;
			const e1 = node.e1;
			expect(await e1()).toBe("e1");
			expect(await node.e2()).toBe("e2");
			await api.slothlet.api.remove("m1");
			expect(api.extra.cns).toBe(node);
			expect(Object.keys(api.extra.cns)).toEqual(["e2"]);
			expect(await node.e2()).toBe("e2");
			expect(api.extra.cns.e1).toBeUndefined();
			expect(await answer(() => e1())).toBe("throws");
		} finally {
			await shut();
		}
	});

	it("the node keeps the next module's function when the first module's is removed, and answers with it", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "f1", "m1");
			await addFolder(api, "extra", "f2", "m2", "merge");
			expect(await api.extra.cns()).toBe("f1");
			const first = api.extra.cns;
			await api.slothlet.api.remove("m1");
			expect(await api.extra.cns()).toBe("f2");
			expect(await answer(() => first())).not.toBe("f1");
		} finally {
			await shut();
		}
	});

	it("an add after the removal brings the path back, and the held reference from before stays dead", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			const before = api.extra.leaf;
			expect(await before()).toBe("l1");
			await api.slothlet.api.remove("m1");
			await addFolder(api, "extra", "x1", "m1");
			expect(await api.extra.leaf()).toBe("l1");
			expect(api.extra.leaf).not.toBe(before);
			expect(await answer(() => before())).toBe("throws");
		} finally {
			await shut();
		}
	});

	it("a write the host made on a removed module's node does not come back with the module", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "extra", "x1", "m1");
			api.extra.h = 1;
			expect(api.extra.h).toBe(1);
			await api.slothlet.api.remove("m1");
			expect(api.extra).toBeUndefined();
			await addFolder(api, "extra", "x1", "m1");
			expect(api.extra.h).toBeUndefined();
			expect(Object.keys(api.extra).sort()).toEqual(["leaf", "sub", "z"]);
		} finally {
			await shut();
		}
	});

	it("removing the module takes every member it brought, and a member another module brought at the same node stays", async () => {
		const { api, shut } = await boot(config);
		try {
			await addFolder(api, "tree.first", "a1/first", "m1", "merge");
			expect(await api.tree.first.cns.y1()).toBe("y1");
			await api.slothlet.api.remove("m1");
			expect(api.tree.first.cns.y1).toBeUndefined();
			expect(Object.keys(api.tree.first.cns)).toEqual(["y"]);
			expect(await api.tree.first.cns()).toBe("cns");
			expect(await api.tree.first.deep()).toBe("deep");
		} finally {
			await shut();
		}
	});
});
