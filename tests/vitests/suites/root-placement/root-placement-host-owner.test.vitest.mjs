/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-host-owner.test.vitest.mjs
 *	@Date: 2026-12-19T10:53:51-08:00 (1797706431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:27:43-08:00 (1797712063)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member the host writes on the api root is the root module's, as what slothlet loads from base at init
 * is (#1717): the root module's code reads, replaces and deletes it under `policy: "deny"` with the owner grant, as
 * it does a member base loaded, and still does after a reload; another module is judged by the path rules. Eager and
 * lazy, async and live. Rows that need it are `it.fails` until #1690, which makes the host's member the root module's, lands.
 *
 * Fixture: `api_tests/api_test_root_placement` (`base/act.mjs` is root-module code).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(MATRIX)("a member the host writes is the root module's — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load(permissions) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, permissions });
		return api;
	}

	it.fails("the impl:created event names the module the base load is owned by (#1717, lands with #1690)", async () => {
		await load({ mode: "on", policy: "allow" });
		const created = [];
		api.slothlet.lifecycle.on("impl:created", (data) => created.push(data.module));
		api.hostMade = { v: 1 };
		api.act.change("assign", "baseMade", 1);
		expect(created[0]).toBe(created[1]);
		expect(created[0]).toEqual(expect.any(String));
	});

	it.fails("root-module code reads, replaces and deletes it under policy deny with the owner grant (#1717, lands with #1690)", async () => {
		await load({ mode: "on", policy: "deny", owner: true });
		api.hostMade = { v: 1 };
		expect(api.act.readV("seed")).toBe(1);
		expect(api.act.readV("hostMade")).toBe(1);
		expect(api.act.change("assign", "hostMade", { v: 2 })).toBe("done");
		expect(api.hostMade.v).toBe(2);
		expect(api.act.change("delete", "hostMade")).toBe("done");
		expect("hostMade" in api).toBe(false);
	});

	it.fails("root-module code still reads it after a reload (#1717, lands with #1690)", async () => {
		await load({ mode: "on", policy: "deny", owner: true });
		api.hostMade = { v: 1 };
		await api.slothlet.reload();
		expect(api.hostMade.v).toBe(1);
		expect(api.act.readV("hostMade")).toBe(1);
	});

	it("without the owner grant, policy deny answers root-module code's read of it as of a member base loaded", async () => {
		await load({ mode: "on", policy: "deny" });
		api.hostMade = { v: 1 };
		expect(api.act.readV("hostMade")).toBe(api.act.readV("seed"));
	});
});
