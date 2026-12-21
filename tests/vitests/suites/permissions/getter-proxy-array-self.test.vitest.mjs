/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-proxy-array-self.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:40-08:00 (1797814300)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a module put into a module's Proxy array is handed back to the module that put it there as
 * itself, as an element of the plain array beside it is (#1469): the reader reads its own object's member, where a deny
 * on the element's path refuses a read of anything else the array holds.
 * @module tests/vitests/suites/permissions/getter-proxy-array-self
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_proxy_array_self");
const DENIED = "PERMISSION_DENIED";

describe.each(getMatrixConfigs({}))("an object the reader put in a Proxy array > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with `user` denied the member's path under one array.
	 * @param {string} which - The array the deny names.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(which) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: `ns.${which}.4.a`, effect: "deny" }] }
		});
		await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
		return api;
	}

	it("the Proxy array hands the reader its own object back, as the plain array does", async () => {
		await load("parr");
		await api.user.put(4);
		expect(await api.user.read("parr", 4)).toBe("mine");
	});

	it("the plain array beside it reads its own object under the same deny", async () => {
		await load("arr");
		await api.user.put(4);
		expect(await api.user.read("arr", 4)).toBe("mine");
	});

	it("the Proxy array refuses a read of an object the module itself put there", async () => {
		await load("parr");
		await api.ns.put(4, { a: "theirs" });
		expect(await api.user.read("parr", 4)).toBe(DENIED);
	});
});
