/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-new-member-fronting-proxy.test.vitest.mjs
 *	@Date: 2026-12-19T17:29:35-08:00 (1797730175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:02:34-08:00 (1797735754)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A new member on a node fronting a module's own Proxy is only the Proxy contributor's to create, and a
 * module creates on a node its files merged into only where its contribution there is live (#1552).
 *
 * @description
 * The members of a node fronting a module's own Proxy belong to the module that contributed the Proxy, a member not
 * there yet included (#1627). Under `policy: "deny"` with `owner: true` and no rules, a module merged at the api root
 * whose file lands on that node is refused creating a member there with `PERMISSION_DENIED`, as it is refused writing
 * one the Proxy has, and the Proxy stays as it was. The root module, which contributed the Proxy, creates there. With
 * the permission system off the create goes through. A rule granting the merged module's leaf `owner.store.conn.**:write`
 * decides the write before ownership is asked, so the leaf creates a member and writes one the Proxy has.
 *
 * A module counts on a node's record only where what it placed there is live: one whose primitive lost the merge to the
 * node, at the top of its module or below it, and one whose entry a replace took off the api, are refused creating on the
 * node, with the owner grant on or off. One whose namespace merged its
 * members onto the function that kept the place still creates there, once a rule lets it read that function.
 *
 * Fixture: base `api_tests/api_test_1627_merged_proxy_owner/api` (the root module's Proxy at `owner.store.conn`, holding
 * `mark`; `owner.write.conn.fresh` creates `brandNew` on it). `api_tests/api_test_1690_new_member_fronting_proxy`:
 * `x/` lands `owner.store.conn.xw` (`write(key, value)` on the Proxy's node); `loss/` merges a primitive at
 * `owner.store` and a writer `lw` on that node; `topw/` places a namespace `wn` and `topp/` merges a primitive `wn` at
 * the top of its module and a writer `pw` on that namespace; `shadow/` merges `sx` into `owner.write` and a writer `sw` on that node,
 * and `replacer/` replaces `owner`; `callable/` merges a namespace onto the function `owner.write.conn.fresh` and a writer
 * `cw` on it. Each module is added at the api root with `collision: { mode: "merge" }`.
 *
 * @module tests/vitests/suites/permissions/permissions-new-member-fronting-proxy
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

// Resolved directly, as the suites that keep a fixture of their own do (see reload-leaf-file-registry).
const BASE = path.resolve(__dirname, "../../../../api_tests/api_test_1627_merged_proxy_owner/api");
const FIXTURE = path.resolve(__dirname, "../../../../api_tests/api_test_1690_new_member_fronting_proxy");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** Every default denied, the owner grant on, and no rules. */
const DENY = { mode: "on", policy: "deny", owner: true, rules: [] };

describe.each(CONFIGS)("new members on a node fronting a module's own Proxy — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the root module and add each named fixture module at the api root, merged.
	 * @param {object} permissions - The permissions config.
	 * @param {string[]} modules - The fixture folders to add, in order.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions, modules) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
		for (const name of modules) await api.slothlet.api.add("", path.join(FIXTURE, name), { id: name, collision: { mode: "merge" } });
		return api;
	}

	it("refuses a module merged onto the node creating a member of the Proxy, as it refuses writing one it has", async () => {
		await load(DENY, ["x"]);
		expect(await api.owner.store.conn.xw.write("xFresh", "x")).toBe("PERMISSION_DENIED");
		expect(await api.owner.store.conn.xw.write("mark", "x")).toBe("PERMISSION_DENIED");
		expect("xFresh" in api.owner.store.conn).toBe(false);
		expect(api.owner.store.conn.mark).toBe("inside");
	});

	it("lets the module that contributed the Proxy create a member of it", async () => {
		await load(DENY, ["x"]);
		expect(await api.owner.write.conn.fresh("o")).toBe("o");
		expect(api.owner.store.conn.brandNew).toBe("o");
	});

	it("lets the merged module create a member of the Proxy with the permission system off", async () => {
		await load({ mode: "off" }, ["x"]);
		expect(await api.owner.store.conn.xw.write("xFresh", "x")).toBe("done");
		expect(api.owner.store.conn.xFresh).toBe("x");
	});

	it("lets a write grant for the merged module's leaf create a member of the Proxy and write one it has", async () => {
		// A write rule decides before ownership: an allowing one grants the write (and the read with it) to the callers it
		// names, so the Proxy's contributor is not asked.
		await load({ ...DENY, rules: [{ caller: "owner.store.conn.xw.**", target: "owner.store.conn.**:write", effect: "allow" }] }, ["x"]);
		expect(await api.owner.store.conn.xw.write("xFresh", "x")).toBe("done");
		expect(await api.owner.store.conn.xw.write("mark", "x")).toBe("done");
		expect(api.owner.store.conn.xFresh).toBe("x");
		expect(api.owner.store.conn.mark).toBe("x");
	});

	it("refuses a module whose primitive lost the merge creating a member of the node that kept the place", async () => {
		await load(DENY, ["loss"]);
		expect(await api.lw.write("made", 1)).toBe("PERMISSION_DENIED");
		expect(Object.hasOwn(api.owner.store, "made")).toBe(false);
	});

	it.each([
		["with the owner grant", DENY],
		["without the owner grant", { mode: "on", policy: "deny", rules: [] }]
	])(
		"refuses a module whose primitive lost the merge at the top of its module creating a member of the namespace there, %s",
		async (_label, permissions) => {
			await load(permissions, ["topw", "topp"]);
			expect(typeof api.wn.wops.op).toBe("function");
			expect(await api.pw.write("m", 1)).toBe("PERMISSION_DENIED");
			expect(Object.hasOwn(api.wn, "m")).toBe(false);
		}
	);

	it("refuses a module whose entry a replace took off the api creating a member of the node that replaced it", async () => {
		await load(DENY, ["shadow"]);
		await api.slothlet.api.add(["owner"], path.join(FIXTURE, "replacer"), { id: "replacer", collision: { mode: "replace", force: true } });
		expect(await api.sw.write("made", 1)).toBe("PERMISSION_DENIED");
		expect(Object.hasOwn(api.owner.write, "made")).toBe(false);
	});

	it("lets a module whose namespace merged its members onto a function create a member of that function", async () => {
		// The rule lets its leaf read the function, which creating a member inside it needs; the new member's own path is
		// decided by the default, so the module's place on the function's record answers it.
		await load({ ...DENY, rules: [{ caller: "cw.**", target: "owner.write.conn.fresh", effect: "allow" }] }, ["callable"]);
		expect(typeof api.owner.write.conn.fresh.extra).toBe("function");
		expect(await api.cw.write("made", 1)).toBe("done");
		expect(api.owner.write.conn.fresh.made).toBe(1);
	});
});
