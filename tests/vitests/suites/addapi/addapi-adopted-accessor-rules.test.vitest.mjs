/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-adopted-accessor-rules.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:00:00-08:00 (1797926400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor an added module's object brings onto a node reads its data under the rules for the node that holds it, in every collision mode (#1469).
 *
 * @description
 * The base mounts `h.box` with a data member `plain`; the added module's `h.box` holds `plain` and a getter `me` that answers `this.plain`. A rule denies
 * `h.box.plain`. Merge and merge-replace carry the getter onto the base's node, and a read of `me` by the host or by a module then runs under that
 * node's rules, so the rule refuses it as a read of `plain` made there would be.
 *
 * @module tests/vitests/suites/addapi/addapi-adopted-accessor-rules
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.resolve("api_tests/api_test_getter_adopted_rules");
const PERMISSIONS = { mode: "on", policy: "allow", rules: [{ caller: "**", target: "h.box.plain", effect: "deny" }] };

for (const { config, name } of getMatrixConfigs()) {
	describe(`an adopted accessor reads under the node that holds it > ${name}`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		const load = async (mode, permissions = PERMISSIONS) => {
			api = await slothlet({
				...config,
				base: path.join(ROOT, "base"),
				silent: true,
				permissions,
				api: { ...config.api, collision: { mode: { initial: "merge", api: mode } }, mutations: { add: true, remove: true } }
			});
			await api.slothlet.api.add("h", path.join(ROOT, "add", "h"), { id: "x" });
		};

		it.each(["merge", "merge-replace"])("%s: a read by the host is refused", async (mode) => {
			await load(mode);
			expect(() => api.h.box.me).toThrow(
				expect.objectContaining({ code: "PERMISSION_DENIED", message: expect.stringContaining("h.box.plain") })
			);
		});

		it.each(["merge", "merge-replace"])("%s: a read by a module is refused", async (mode) => {
			await load(mode);
			await expect((async () => api.r.read.me())()).rejects.toMatchObject({
				code: "PERMISSION_DENIED",
				message: expect.stringContaining("h.box.plain")
			});
		});

		it.each([
			["merge", 1],
			["merge-replace", 2]
		])("%s: with no rule the host and a module read %i", async (mode, expected) => {
			await load(mode, { mode: "on", policy: "allow", rules: [] });
			expect(api.h.box.me).toBe(expected);
			expect(await api.r.read.me()).toBe(expected);
		});

		it("replace: with the rule the host and a module read 2", async () => {
			await load("replace");
			expect(api.h.box.me).toBe(2);
			expect(await api.r.read.me()).toBe(2);
		});
	});
}
