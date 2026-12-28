/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/member-descriptor-denied.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:57:55-08:00 (1798343875)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor a node holds is held from the routes a description and a lookup give (#1470).
 *
 * @description
 * Fixture `api_test_1470_member_descriptor`: `shop` is an object holding the accessors `total` (configurable) and
 * `fixed` (non-configurable), `box` is a class instance holding `size` on its prototype, and `shop.addLater()` defines
 * `late` after boot. The rules refuse `user` the accessors and allow `other` everything.
 *
 * A module the rules refuse a member's read and write was handed the accessor's real getter and setter through the
 * single description and through `__lookupGetter__` / `__lookupSetter__`, and calling them ran them; the read and the
 * assignment were refused. What a description and a lookup hold decides at the call of what they hand out: the
 * description is given, and every half it holds — through the description, a lookup, or a half the reader kept —
 * decides the access it stands for as the module that took it stands, the getter by the read rule and the setter by
 * the write rule, so a half the refused module took refuses whoever runs it, itself, the host or another module
 * alike. A reader the rules allow reads, assigns and runs every route as plain JavaScript has it, and so does the
 * host.
 *
 * @module tests/vitests/suites/permissions/member-descriptor-denied
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_1470_member_descriptor");
/** The fixture's api folder, the base the instances load. */
const BASE = resolve(FIXTURE, "api");

/** The rules that refuse `user` the three accessors of `shop`, and leave `other` everything. */
const denyRules = [
	{ caller: "user.**", target: "shop.total", effect: "deny" },
	{ caller: "user.**", target: "shop.fixed", effect: "deny" },
	{ caller: "user.**", target: "shop.late", effect: "deny" },
	{ caller: "user.**", target: "box.size", effect: "deny" }
];

describe.each(getMatrixConfigs({}))(
	"a member accessor's description and lookups refuse the reader its read refuses — $name",
	({ config }) => {
		const { mode, runtime } = config;
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Build the instance with the deny rules on `user`.
		 * @returns {Promise<object>} The instance, its `user` and `other` modules loaded.
		 */
		const build = async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: denyRules } });
			await api.user;
			await api.other;
			return api;
		};

		it("the refused module's read and assignment of the accessor are refused", async () => {
			await build();
			const row = await api.user.probe();
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
		});

		it("the refused module's description of the accessor holds halves that refuse it at their call", async () => {
			await build();
			const row = await api.user.probe();
			expect(row.described).toBe(true);
			expect(row.holdsGet).toBe(true);
			expect(row.holdsSet).toBe(true);
			expect(row.descGet).toBe("PERMISSION_DENIED");
			expect(row.descSet).toBe("PERMISSION_DENIED");
		});

		it("in a full run, the refused module's description holds halves that refuse it as outside one does", async () => {
			await build();
			const row = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.probe() });
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
			expect(row.described).toBe(true);
			expect(row.lookupGet).toBe("PERMISSION_DENIED");
			expect(row.lookupSet).toBe("PERMISSION_DENIED");
		});

		it("the refused module's lookups hold halves that refuse it at their call", async () => {
			await build();
			const row = await api.user.probe();
			expect(row.lookupGet).toBe("PERMISSION_DENIED");
			expect(row.lookupSet).toBe("PERMISSION_DENIED");
		});

		it("the halves the refused module keeps refuse whoever runs them, itself, the host or another module", async () => {
			await build();
			const kept = await api.user.keepHalves();
			expect(kept.kept).toBe(true);
			// The module that took them runs them: refused, as its own read and assignment are.
			expect(await api.user.runGivenGet(kept.get)).toBe("PERMISSION_DENIED");
			expect(await api.user.runGivenSet(kept.set)).toBe("PERMISSION_DENIED");
			// The host and an allowed module run them: the half decides as the module that took it stands.
			const host = await api.shop;
			expect(() => kept.get.call(host)).toThrowError(expect.objectContaining({ code: "PERMISSION_DENIED" }));
			expect(() => kept.set.call(host, 5)).toThrowError(expect.objectContaining({ code: "PERMISSION_DENIED" }));
			expect(await api.other.runGivenGet(kept.get)).toBe("PERMISSION_DENIED");
			expect(await api.other.runGivenSet(kept.set)).toBe("PERMISSION_DENIED");
		});

		it("with read gating off, a module refused only the write takes no setter that runs", async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					gating: { read: false },
					rules: [{ caller: "user.**", target: "shop.total:write", effect: "deny" }]
				}
			});
			await api.user;
			const row = await api.user.probe();
			// The read gate is off, so the read and the description answer as they do with no rule; the setter the
			// description holds is still the write check's (#1470): the module refused only the write is refused at
			// its call, and takes no setter that runs.
			expect(row.read).toBe("7");
			expect(row.described).toBe(true);
			expect(row.descSet).toBe("PERMISSION_DENIED");
			expect(await api.user.runGivenSet((await api.user.keepHalves()).set)).toBe("PERMISSION_DENIED");
		});

		it("the allowed module reads, assigns and runs every route, as plain JavaScript answers it", async () => {
			await build();
			const row = await api.other.probe();
			expect(row.read).toBe("7");
			expect(row.assign).toBe("ran");
			expect(row.described).toBe(true);
			expect(row.holdsGet).toBe(true);
			expect(row.holdsSet).toBe(true);
			expect(row.descGet).toBe("ran:5");
			expect(row.descSet).toBe("ran");
			expect(row.lookupGet).toBe("ran:5");
			expect(row.lookupSet).toBe("ran");
		});

		it("the host reads it and runs the halves its own description holds", async () => {
			await build();
			const shop = await api.shop;
			const descriptor = Object.getOwnPropertyDescriptor(shop, "total");
			expect(typeof descriptor?.get).toBe("function");
			expect(descriptor.get.call(shop)).toBe(7);
			descriptor.set.call(shop, 5);
			expect(shop.total).toBe(5);
		});

		it("a half the allowed module keeps is held to whoever runs it, the host's run answering as the host's read does", async () => {
			await build();
			const kept = await api.other.keepHalves();
			expect(kept.kept).toBe(true);
			expect(await api.user.runGivenGet(kept.get)).toBe("PERMISSION_DENIED");
			expect(await api.user.runGivenSet(kept.set)).toBe("PERMISSION_DENIED");
			const host = await api.shop;
			expect(kept.get.call(host)).toBe(7);
		});

		it("the module's fixed accessor is described to the refused module with halves that refuse it at their call", async () => {
			await build();
			const row = await api.user.probeFixed();
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
			// The node holds the member on its own shell, which reports it configurable, so the description holds it
			// with halves that decide at their call (#1470): the refused reader is refused at the call of each half,
			// as its read and its assignment are.
			expect(row.described).toBe(true);
			expect(row.descGet).toBe("PERMISSION_DENIED");
			expect(row.descSet).toBe("PERMISSION_DENIED");
			expect(row.lookupGet).toBe("PERMISSION_DENIED");
			expect(row.lookupSet).toBe("PERMISSION_DENIED");
		});

		it("the allowed module reads and runs the fixed accessor's every route", async () => {
			await build();
			const row = await api.other.probeFixed();
			expect(row.read).toBe("F0");
			expect(row.assign).toBe("ran");
			expect(row.described).toBe(true);
			expect(row.descGet).toBe("ran:F5");
			expect(row.descSet).toBe("ran");
			expect(row.lookupGet).toBe("ran:F5");
			expect(row.lookupSet).toBe("ran");
		});

		it("a sealed node's accessor is described with halves that refuse the refused module at their call", async () => {
			await build();
			const shop = await api.shop;
			Object.seal(shop);
			// The invariants bind a sealed member's description, so it is given: each half it holds refuses at its call,
			// as the read and the assignment the member's path is held to are refused (#1470).
			const row = await api.user.probeFixed();
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
			expect(row.described).toBe(true);
			expect(row.descGet).toBe("PERMISSION_DENIED");
			expect(row.descSet).toBe("PERMISSION_DENIED");
			expect(row.lookupGet).toBe("PERMISSION_DENIED");
			expect(row.lookupSet).toBe("PERMISSION_DENIED");
			const allowed = await api.other.probeFixed();
			expect(allowed.read).toBe("F0");
			expect(allowed.descGet).toBe("ran:F5");
			expect(allowed.lookupGet).toBe("ran:F5");
		});

		it("an accessor the owner defines after boot is described to the refused module with halves that refuse it, as a built one is", async () => {
			await build();
			expect(await api.shop.addLater()).toBe("added");
			const row = await api.user.probeLate();
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
			expect(row.described).toBe(true);
			expect(row.descGet).toBe("PERMISSION_DENIED");
			expect(row.descSet).toBe("PERMISSION_DENIED");
			expect(row.lookupGet).toBe("PERMISSION_DENIED");
			expect(row.lookupSet).toBe("PERMISSION_DENIED");
			const allowed = await api.other.probeLate();
			expect(allowed.read).toBe("L0");
			expect(allowed.assign).toBe("ran");
			expect(allowed.descGet).toBe("ran:L5");
			expect(allowed.descSet).toBe("ran");
			expect(allowed.lookupGet).toBe("ran:L5");
			expect(allowed.lookupSet).toBe("ran");
		});

		it("the class instance's accessor is held from the refused module's routes as a member's is", async () => {
			await build();
			const row = await api.user.probeBox();
			expect(row.read).toBe("PERMISSION_DENIED");
			expect(row.assign).toBe("PERMISSION_DENIED");
			const allowed = await api.other.probeBox();
			expect(allowed.read).toBe("3");
			expect(allowed.assign).toBe("ran");
			expect(allowed.descGet).toBe("ran:5");
		});
	}
);
