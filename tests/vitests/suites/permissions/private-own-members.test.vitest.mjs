/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/private-own-members.test.vitest.mjs
 *	@Date: 2026-12-14T01:18:48-08:00 (1797239928)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T01:32:25-08:00 (1797240745)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module reads and changes its own private members under the default `permissions.private.scope`
 * (`"module"`) with permissions on (#1488).
 *
 * @description
 * A `_`-prefixed member is private to its module: code of the module that owns the node reads it and writes to the node
 * that holds it, and code of any other module is refused. The node is a module's own Proxy over a data object that holds
 * a private member, and a plain data object that holds one, with named exports beside them; the owner reads `_v`, changes
 * the prototype of a node that holds a private member and writes a public member, and a module added separately is refused
 * the read.
 * Eager and lazy mode, the async and live runtime.
 * @module tests/vitests/suites/permissions/private-own-members
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_private_own_members/api");
const FOREIGN = resolve("api_tests/api_test_private_own_members_foreign");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a module and its own private members ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance with permissions on and the default private scope.
	 * @returns {Promise<object>} The api.
	 */
	const build = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow" } });
		await api.m.def;
		await api.m.data;
		await api.slothlet.api.add("other", FOREIGN);
		await api.other.reader;
		return api;
	};

	it("lets the module read its own private member", async () => {
		await build();
		expect(await api.m.def.ownV()).toBe(0);
	});

	it("lets a module of a plain data object read its own private member", async () => {
		await build();
		expect(await api.m.data.ownV()).toBe(0);
	});

	it("lets the module write a public member of its own node", async () => {
		await build();
		expect(await api.m.def.ownN(11)).toBe(11);
	});

	it("lets the module change the prototype of its own node, which holds a private member", async () => {
		await build();
		expect(await api.m.data.ownProto({ p: 1 })).toBe(true);
	});

	// The issue's own case: setting the prototype of a node that fronts a module's own Proxy over data holding a private
	// member. The privacy answer no longer refuses it, but the node's `setPrototypeOf` answers false for a Proxy export, so
	// the write throws a `TypeError` where plain JavaScript sets the prototype through the Proxy's own trap. Routing it to the
	// module's Proxy trap is #1394; its change makes this row pass, and `it.fails` then flips to a plain `it`.
	it.fails("lets the module change the prototype of its own Proxy node (#1394)", async () => {
		await build();
		expect(await api.m.def.ownProto({ p: 1 })).toBe(true);
	});

	it("refuses a module that does not own the node its private member", async () => {
		await build();
		await expect(Promise.resolve().then(() => api.other.reader.foreignV())).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});
});
