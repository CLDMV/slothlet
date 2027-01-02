/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/proxy-member-after-drop.test.vitest.mjs
 *	@Date: 2026-12-18T20:25:45-08:00 (1797654345)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:41:37-08:00 (1797673297)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member written or mounted on a node holding a module's own Proxy, after the Proxy dropped it, is listed and serializes, with rules set as with none.
 * @module tests/vitests/suites/unified-wrapper/proxy-member-after-drop
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
let scratch = null;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
	if (scratch !== null) rmSync(scratch, { recursive: true, force: true });
	scratch = null;
});

// A copy of the fixture the test may edit: the shared fixture is never written.
const copyFixture = () => {
	const root = resolve("tmp", "proxy-member-after-drop");
	mkdirSync(root, { recursive: true });
	scratch = mkdtempSync(join(root, "run-"));
	cpSync(FIXTURE, scratch, { recursive: true });
	return scratch;
};
const editMember = (dir, to = "o: { k: 2 }") => {
	const file = join(dir, "pd", "pd.mjs");
	writeFileSync(file, readFileSync(file, "utf8").replace("o: { k: 1 }", to));
};
// A lazy node's load after a reload is code the module runs, which the test runner's loader runs through `vm`: opened
// to every caller, as the permission suites with live loads do.
const withCode = (permissions) =>
	permissions?.mode === "on"
		? { ...permissions, rules: [...(permissions.rules ?? []), { caller: "**", target: "capability:code", effect: "allow" }] }
		: permissions;
const RELOADS = [
	["api.reload", (a) => a.slothlet.api.reload()],
	["full reload", (a) => a.slothlet.reload()]
];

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
			for (const removal of ["scoped", "path"]) {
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
		expect(Object.keys(api.pd.deep.l2)).toContain("o");
		expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1}');
	});

	it.each(CONFIGS)("a mount over a member the folder holds serializes both before and after a reload (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "x" });
		expect(Object.keys(JSON.parse(JSON.stringify(api.pd.deep.l2.o))).sort()).toEqual(["d4", "k", "l2"]);
		await api.slothlet.api.reload();
		expect(Object.keys(JSON.parse(JSON.stringify(api.pd.deep.l2.o))).sort()).toEqual(["d4", "k", "l2"]);
		await api.slothlet.api.remove("x");
		expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1}');
	});

	it.each(CONFIGS)("a mount removed by its path, by id or by both leaves its members off the node (%s)", async (_label, permissions) => {
		for (const removal of ["id", "path"]) {
			api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m" });
			if (removal === "id") await api.slothlet.api.remove("m");
			else await api.slothlet.api.remove("pd.deep.l2.o");
			expect(Object.keys(api.pd.deep.l2.o ?? {})).not.toContain("d4");
			expect(Object.keys(api.pd.deep.l2.o ?? {})).not.toContain("l2");
			api.pd.ctl.drop("o");
			expect(Object.keys(api.pd.deep.l2)).toEqual(["a"]);
			await api.shutdown();
		}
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
	it.each(CONFIGS)(
		"a mount nested under a member the folder holds leaves that member as it was once removed (%s)",
		async (_label, permissions) => {
			api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o.n.m", resolve(FIXTURE, "d4"), { id: "m" });
			await api.slothlet.api.remove("m");
			expect(JSON.stringify(api.pd.deep.l2)).toBe('{"a":1,"o":{"k":1}}');
		}
	);

	it.each(CONFIGS)("a mount that restores nothing leaves no emptied namespace behind (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.slothlet.api.add("a.b.c", resolve(FIXTURE, "d4"), { id: "m" });
		await api.slothlet.api.remove("m");
		expect("a" in api).toBe(false);
	});
	describe.each([
		["api.reload", (a) => a.slothlet.api.reload()],
		["full reload", (a) => a.slothlet.reload()]
	])("a reload (%s) over a mount on a member the folder holds", (_kind, reload) => {
		it.each(CONFIGS)("reads the value the file holds now and the remove leaves only that (%s)", async (_label, permissions) => {
			const dir = copyFixture();
			api = await load({ base: dir, mode, runtime, silent: true }, permissions);
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o", resolve(dir, "d4"), { id: "x" });
			editMember(dir);
			await reload(api);
			expect(api.pd.deep.l2.o.k).toBe(2);
			expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["d4", "k", "l2"]);
			await api.slothlet.api.remove("x");
			expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":2}');
		});
	});

	it.each(CONFIGS)("a path removal takes every mount on the node and leaves the folder's member (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m1" });
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d3"), { id: "m2" });
		expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["d3", "d4", "k", "l2"]);
		await api.slothlet.api.remove("pd.deep.l2.o");
		expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1}');
		expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["k"]);
		expect(JSON.stringify(api.pd.deep.l2)).toBe('{"a":1,"o":{"k":1}}');
	});
	it.each(CONFIGS)("a value the host assigned under a mount stays the host's through api.reload (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.deep.l2.o = { z: 9 };
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "x" });
		await api.slothlet.api.reload();
		await api.pd;
		expect(api.pd.deep.l2.o.z).toBe(9);
		expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["d4", "l2", "z"]);
		await api.slothlet.api.remove("x");
		expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"z":9}');
	});

	it.each(CONFIGS)("a value the host assigned under a mount stays the host's through a full reload (%s)", async (_label, permissions) => {
		api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
		await api.pd;
		void api.pd.deep.l2.o;
		api.pd.deep.l2.o = { z: 9 };
		await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "x" });
		await api.slothlet.reload();
		await api.pd;
		expect(api.pd.deep.l2.o.z).toBe(9);
		expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["d4", "l2", "z"]);
		await api.slothlet.api.remove("x");
		expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"z":9}');
	});

	it.each(CONFIGS)(
		"a value the host assigned at a new key under a mount stays the host's through either reload (%s)",
		async (_label, permissions) => {
			for (const [, reload] of RELOADS) {
				api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
				await api.pd;
				void api.pd.deep.l2.o;
				api.pd.deep.l2.n = { z: 9 };
				await api.slothlet.api.add("pd.deep.l2.n", resolve(FIXTURE, "d4"), { id: "x" });
				await reload(api);
				await api.pd;
				expect(Object.keys(api.pd.deep.l2.n).sort()).toEqual(["d4", "l2", "z"]);
				await api.slothlet.api.remove("x");
				expect(JSON.stringify(api.pd.deep.l2.n)).toBe('{"z":9}');
				await api.shutdown();
			}
		}
	);

	it.each(CONFIGS)("two mounts removed by id one at a time leave the folder's member (%s)", async (_label, permissions) => {
		for (const order of [
			["m1", "m2"],
			["m2", "m1"]
		]) {
			api = await load({ base: FIXTURE, mode, runtime, silent: true }, permissions);
			await api.pd;
			void api.pd.deep.l2.o;
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d4"), { id: "m1" });
			await api.slothlet.api.add("pd.deep.l2.o", resolve(FIXTURE, "d3"), { id: "m2" });
			await api.slothlet.api.remove(order[0]);
			expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(order[0] === "m1" ? ["d3", "k", "l2"] : ["d4", "k", "l2"]);
			await api.slothlet.api.remove(order[1]);
			expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1}');
			expect(Object.keys(api.pd.deep.l2.o)).toEqual(["k"]);
			await api.shutdown();
		}
	});

	it.each(CONFIGS)(
		"a mount's member wins over the folder's member of the same name, and its removal leaves the folder's (%s)",
		async (_label, permissions) => {
			for (const removal of ["id", "path"]) {
				const dir = copyFixture();
				editMember(dir, "o: { k: 1, d4: { own: 1 } }");
				api = await load({ base: dir, mode, runtime, silent: true }, permissions);
				await api.pd;
				void api.pd.deep.l2.o;
				await api.slothlet.api.add("pd.deep.l2.o", resolve(dir, "d4"), { id: "x" });
				expect(Object.keys(api.pd.deep.l2.o.d4)).toEqual(["l2"]);
				await api.slothlet.api.remove(removal === "id" ? "x" : "pd.deep.l2.o");
				expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1,"d4":{"own":1}}');
				await api.shutdown();
				rmSync(dir, { recursive: true, force: true });
				scratch = null;
			}
		}
	);

	it.each(CONFIGS)(
		"a mount's member wins over the folder's member of the same name through either reload (%s)",
		async (_label, permissions) => {
			for (const [, reload] of RELOADS) {
				const dir = copyFixture();
				editMember(dir, "o: { k: 1, d4: { own: 1 } }");
				api = await load({ base: dir, mode, runtime, silent: true }, permissions);
				await api.pd;
				void api.pd.deep.l2.o;
				await api.slothlet.api.add("pd.deep.l2.o", resolve(dir, "d4"), { id: "x" });
				await reload(api);
				await api.pd;
				expect(Object.keys(api.pd.deep.l2.o.d4)).toEqual(["l2"]);
				expect(Object.keys(api.pd.deep.l2.o).sort()).toEqual(["d4", "k", "l2"]);
				await api.slothlet.api.remove("x");
				expect(JSON.stringify(api.pd.deep.l2.o)).toBe('{"k":1,"d4":{"own":1}}');
				await api.shutdown();
				rmSync(dir, { recursive: true, force: true });
				scratch = null;
			}
		}
	);

	it.each(CONFIGS)(
		"a member the file changed reads its new value after either reload, with no mount on it (%s)",
		async (_label, permissions) => {
			for (const [, reload] of RELOADS) {
				const dir = copyFixture();
				api = await load({ base: dir, mode, runtime, silent: true }, withCode(permissions));
				await api.pd;
				void api.pd.deep.l2.o;
				editMember(dir);
				await reload(api);
				await api.pd;
				expect(api.pd.deep.l2.o.k).toBe(2);
				expect(JSON.stringify(api.pd.deep.l2)).toBe('{"a":1,"o":{"k":2}}');
				await api.shutdown();
				rmSync(dir, { recursive: true, force: true });
				scratch = null;
			}
		}
	);
});
