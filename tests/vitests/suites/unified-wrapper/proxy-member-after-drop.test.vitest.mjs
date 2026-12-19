/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/proxy-member-after-drop.test.vitest.mjs
 *	@Date: 2026-12-18T20:25:45-08:00 (1797654345)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:44:33-08:00 (1797666273)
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
const CONFIGS = [
	["no rules", NO_RULES],
	["rules", RULES],
	["permissions unset", undefined],
	["permissions disabled", { mode: "disabled" }]
];
const load = (options, permissions) => slothlet({ ...options, ...(permissions === undefined ? {} : { permissions }) });

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a member made after the Proxy dropped it ($mode, $runtime)", ({ mode, runtime }) => {
	it.each(CONFIGS)("an assigned value is listed and serialized (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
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

	it.each(CONFIGS)("a mounted module is listed and serialized (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"));
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a", "o"]);
		expect(Object.keys(JSON.parse(JSON.stringify(api.pd.deep.l2)))).toEqual(["a", "o"]);
	});

	it.each(CONFIGS)("a mount that was removed before the drop leaves no member listed (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
		await api.slothlet.api.remove("m");
		api.pd.ctl.drop("o");
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
		expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
	});

	it.each(CONFIGS)("a mount removed after the drop leaves no member listed (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.ctl.drop("o");
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
		await api.slothlet.api.remove("m");
		expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
		expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
	});

	it.each(CONFIGS)("a node two mounts share stays listed while either is mounted (%s)", async (_label, permissions) => {
		for (const [first, second] of [
			["x", "y"],
			["y", "x"]
		]) {
			api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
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

	it.each(CONFIGS)(
		"a mount removed from one path while its module keeps another leaves no member listed (%s)",
		async (_label, permissions) => {
			// With the rules off, removing by path leaves the mount's members on the node, as on next: only the scoped removal is held here.
			const rulesOff = permissions === undefined || permissions.mode === "disabled";
			for (const removal of rulesOff ? ["scoped"] : ["scoped", "path"]) {
				api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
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
		}
	);
	it.each(CONFIGS)("a mount removed after a full reload leaves its parent standing (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "x" });
		await api.slothlet.api.reload();
		await api.slothlet.api.remove("x");
		expect(Object.keys(api.pd.deep)).toEqual(["l2"]);
		const held = JSON.parse(JSON.stringify(api.pd.deep.l2));
		expect(held.o?.d4).toBeUndefined();
		expect(held.o?.l2).toBeUndefined();
	});

	it.each(CONFIGS)(
		"a module that is the only owner of its mount, removed from that path, leaves no member listed (%s)",
		async (_label, permissions) => {
			api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
			await api.slothlet.api.remove("pd.deep.l2.o", "m");
			api.pd.ctl.drop("o");
			expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
			expect(JSON.stringify(api.pd.deep.l2)).toBe(JSON.stringify({ a: 1 }));
		}
	);
});
