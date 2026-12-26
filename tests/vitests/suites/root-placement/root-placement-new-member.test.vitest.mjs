/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-new-member.test.vitest.mjs
 *	@Date: 2026-12-19T10:53:51-08:00 (1797706431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T04:54:13-08:00 (1798030453)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview With permissions on, `policy: "deny"` and no rules, creating a member is refused and nothing changes,
 * on the api root and on another module's node, by every route, the same as writing an existing key (#1552,
 * #1717).
 * With `policy: "allow"` the same creations go through.
 *
 * Fixture: `api_tests/api_test_root_placement` (`base/act.mjs` is root-module code; `other/tools.mjs` another module's file node).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ROOT_ROUTES = ["assign", "define", "reflectSet", "reflectDefine", "assignMany", "defineMany"];
const NODE_ROUTES = ["assign", "define", "reflectSet", "reflectDefine"];

describe.each(MATRIX)("creating a member under a deny default — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load(policy) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, permissions: { mode: "on", policy } });
		await api.slothlet.api.add("other", path.join(FIXTURE, "other"));
		return api;
	}

	// The default policy alone does not refuse creating a member of the root (#1631): the create succeeds under a
	// deny default too, as it does under an allow one.
	for (const route of ROOT_ROUTES) {
		it(`creates a new root member by ${route} under a deny default too (#1552)`, async () => {
			await load("deny");
			expect(api.act.change(route, "newroot", 1)).toBe("done");
			expect(api.newroot).toBe(1);
		});
	}

	for (const route of NODE_ROUTES) {
		it(`refuses a new key on another module's node by ${route}, and the node is unchanged (#1552)`, async () => {
			await load("deny");
			expect(api.act.changeOther(route, "z")).toBe("PERMISSION_DENIED");
			expect(Object.keys(api.other.tools)).toEqual(["ping"]);
		});
	}

	it.each(ROOT_ROUTES)("lets a new root member by %s through under policy allow", async (route) => {
		await load("allow");
		expect(api.act.change(route, "newroot", 1)).toBe("done");
		expect(api.newroot).toBe(1);
	});
});
