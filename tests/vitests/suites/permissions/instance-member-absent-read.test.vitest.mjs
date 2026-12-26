/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-absent-read.test.vitest.mjs
 *	@Date: 2026-12-21T02:48:39-08:00 (1797850119)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:04:31-08:00 (1797851071)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a class-instance node or a module's own Proxy node does not have reads as `undefined` under a read deny, as it does on a plain object.
 *
 * @description
 * The rule denies the host every read below the node (`node.**:read`). A member the node holds is refused or emptied by it; a member the node lacks is `undefined`, in eager and lazy, as the plain instance gives it.
 * @module tests/vitests/suites/permissions/instance-member-absent-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeK } from "../../../../api_tests/api_test_instance_member_nodes/lib/instance.mjs";

const BASE = resolve("api_tests/api_test_instance_member_first_read/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NODES = ["ns", "proxied"];

describe.each(CONFIGS)("an absent member of an instance node under a read deny ($mode, $runtime)", ({ mode, runtime }) => {
	const apis = [];
	afterEach(async () => {
		while (apis.length)
			await apis
				.pop()
				.shutdown()
				.catch(() => {});
	});

	it.each(NODES)("%s reads undefined, as the plain instance does", async (name) => {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: `${name}.**:read`, effect: "deny" }] }
		});
		apis.push(api);
		// A module reads it: the host's own reads are not checked by the rules.
		expect(makeK().nope).toBeUndefined();
		expect(await api.user.routesAt([name], "nope", ["read", "descriptor"])).toEqual({ read: "absent", descriptor: "absent" });
		expect(await api.user.routesInRun("full", [name], "nope", ["read"])).toEqual({ read: "absent" });
	});
});
