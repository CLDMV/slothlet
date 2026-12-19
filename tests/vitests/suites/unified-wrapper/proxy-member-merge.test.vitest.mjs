/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/proxy-member-merge.test.vitest.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node that holds a module's own Proxy keeps the members a sibling file adds to it, in lazy mode as in
 * eager, and lists only the keys the Proxy still lists, with rules set as with none (#1436).
 * @module tests/vitests/suites/unified-wrapper/proxy-member-merge
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_proxy_member_merge");
const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NO_RULES = { mode: "on", policy: "allow" };
const RULES = { mode: "on", policy: "allow", rules: [{ caller: "dn.**", target: "pd.deep.l2.other", effect: "deny" }] };

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a node holding a module's own Proxy ($mode, $runtime)", ({ mode, runtime }) => {
	it.each(["d3", "d4"])("%s keeps the member a sibling file adds to the Proxy's node", async (name) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
		await api[name];
		const plain = { a: 1, s: 1 };
		expect(Object.keys(api[name].l2)).toEqual(Object.keys(plain));
		expect(api[name].l2.s).toBe(1);
		expect(JSON.stringify(api[name].l2)).toBe(JSON.stringify(plain));
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("does not list a member the Proxy dropped after it was read (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		const target = { a: 1, o: { k: 1 } };
		const twin = new Proxy(target, {});
		void twin.o;
		delete target.o;
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		expect(Object.keys(api.pd.deep.l2)).toEqual(Object.keys(twin));
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a module listing the Proxy member does not see a dropped member (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		const target = { a: 1, o: { k: 1 } };
		const twin = new Proxy(target, {});
		void twin.o;
		delete target.o;
		expect(await api.dn.probe.run()).toEqual(Object.keys(twin));
	});
});
