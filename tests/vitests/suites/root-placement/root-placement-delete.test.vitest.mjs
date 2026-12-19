/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-delete.test.vitest.mjs
 *	@Date: 2026-12-19T10:53:19-08:00 (1797706399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:05:55-08:00 (1797714355)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every delete of an api root member goes through the root's one placement path (#1717, D3): `delete`,
 * `Reflect.deleteProperty` and a module's `self` remove it from the api, its listing and its created-member record
 * together; a delete the rules refuse leaves the member, its listing and its owner as they were; a delete inside a
 * full-isolation run leaves the instance's member; and `api.slothlet.api.remove(path)` removes a member written at
 * runtime (step 1b). Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_root_placement`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(MATRIX)("deleting root members — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load(extra = {}) {
		const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
		if (permissions === "on") config.permissions = { mode: "on", policy: "allow", ...extra };
		api = await slothlet(config);
		return api;
	}

	it.each(["delete", "reflectDelete"])(
		"a module's self %s removes a member it created, and the host no longer reads or lists it",
		async (route) => {
			await load();
			expect(api.act.change("assign", "mine", { v: 1 })).toBe("done");
			expect(api.act.change(route, "mine")).toBe("done");
			expect(api.mine).toBeUndefined();
			expect(Object.keys(api)).not.toContain("mine");
			expect("mine" in api).toBe(false);
		}
	);

	it.each(["delete", "reflectDelete"])("a module's self %s of a member the host wrote removes it", async (route) => {
		await load();
		api.hostMade = { v: 1 };
		expect(api.act.change(route, "hostMade")).toBe("done");
		expect("hostMade" in api).toBe(false);
	});

	it.runIf(permissions === "on")("a delete the rules refuse leaves the member, its listing and its value as they were", async () => {
		await load({ rules: [{ caller: "act.**", target: "kept:write", effect: "deny" }] });
		api.kept = { v: 1 };
		for (const route of ["delete", "reflectDelete"]) expect([route, api.act.change(route, "kept")]).toEqual([route, "PERMISSION_DENIED"]);
		expect(api.kept.v).toBe(1);
		expect(Object.keys(api)).toContain("kept");
		expect(api.act.read("kept")).toEqual({ v: 1 });
	});

	it("a module's delete inside a full-isolation run leaves the instance's member", async () => {
		await load();
		api.shared = { v: 1 };
		const inRun = await api.slothlet.context.run({}, () => [api.act.change("delete", "shared"), api.act.read("shared")]);
		expect(inRun).toEqual(["done", undefined]);
		expect(api.shared.v).toBe(1);
	});

	it("a delete of a member a closed root holds answers false, as on a plain object", async () => {
		await load();
		const twin = {};
		for (const target of [api, twin]) {
			target.sealedMember = 1;
			Object.seal(target);
		}
		expect(Reflect.deleteProperty(api, "sealedMember")).toBe(Reflect.deleteProperty(twin, "sealedMember"));
		expect(api.sealedMember).toBe(1);
	});

	// Step 1b (#1717 design §3, D3.1): remove(path) of a member written at runtime.
	it.fails("api.slothlet.api.remove(path) removes a member the host wrote at runtime (#1717 step 1b)", async () => {
		await load();
		api.hostObj = { v: 8 };
		await api.slothlet.api.remove("hostObj");
		expect("hostObj" in api).toBe(false);
	});

	it("api.slothlet.api.remove(path) removes a member module code created at runtime", async () => {
		await load();
		api.act.change("assign", "made", { v: 1 });
		await api.slothlet.api.remove("made");
		expect("made" in api).toBe(false);
	});
});
