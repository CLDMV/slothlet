/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/proxy-member-after-drop.test.vitest.mjs
 *	@Date: 2026-12-18T20:25:45-08:00 (1797654345)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:00:11-08:00 (1797663611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member written or mounted on a node holding a module's own Proxy, after the Proxy dropped it, is listed and serializes, with rules set as with none.
 * @module tests/vitests/suites/unified-wrapper/proxy-member-after-drop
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

describe.each(matrix)("a member made after the Proxy dropped it ($mode, $runtime)", ({ mode, runtime }) => {
	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("an assigned value is listed and serialized (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		const target = { a: 1, o: { k: 1 } };
		const twin = new Proxy(target, {});
		void twin.o;
		delete target.o;
		twin.o = { z: 1 };
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		api.pd.deep.l2.o = { z: 1 };
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a", "o"]);
		expect(Object.keys(api.pd.deep.l2)).toEqual(Object.keys(twin));
		expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify(twin));
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a mounted module is listed and serialized (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"));
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a", "o"]);
		expect(Object.keys(JSON.parse(JSON.stringify(api.pd.deep.l2)))).toEqual(["a", "o"]);
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a mount that was removed before the drop leaves no member listed (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		await api.pd;
		void api.pd.deep.l2.o;
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
		await api.slothlet.api.remove("m");
		api.pd.ctl.drop("o");
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
		expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a mount removed after the drop leaves no member listed (%s)", async (_label, permissions) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
		await api.slothlet.api.remove("m");
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
		expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a node two mounts share stays listed while either is mounted (%s)", async (_label, permissions) => {
		for (const [first, second] of [
			["x", "y"],
			["y", "x"]
		]) {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
			await api.pd;
			void api.pd.deep.l2.o;
			api.pd.ctl.drop("o");
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "x" });
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d3"), { id: "y" });
			await api.slothlet.api.remove(first);
			expect(Object.keys(api.pd.deep.l2)).toEqual(["a", "o"]);
			expect(Object.keys(JSON.parse(JSON.stringify(api.pd.deep.l2)))).toEqual(["a", "o"]);
			await api.slothlet.api.remove(second);
			api.pd.ctl.drop("o");
			expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
			await api.shutdown();
		}
	});

	it.each([
		["no rules", NO_RULES],
		["rules", RULES]
	])("a mount removed from one path while its module keeps another leaves no member listed (%s)", async (_label, permissions) => {
		for (const removal of ["scoped", "path"]) {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
			await api.slothlet.api.add("zz", resolve(FIXTURE, "d4"), { id: "m" });
			if (removal === "scoped") await api.slothlet.api.remove("pd.deep.l2.o", "m");
			else await api.slothlet.api.remove("pd.deep.l2.o");
			api.pd.ctl.drop("o");
			expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
			expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
			await api.shutdown();
		}
	});
});
