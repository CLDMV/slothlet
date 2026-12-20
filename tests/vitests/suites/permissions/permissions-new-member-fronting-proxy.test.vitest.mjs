/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-new-member-fronting-proxy.test.vitest.mjs
 *	@Date: 2026-12-19T17:29:35-08:00 (1797730175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:15:05-08:00 (1797740105)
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
 * node, with the owner grant on or off. One whose namespace merged its members onto the function that kept the place
 * still creates there, once a rule lets it read that function.
 *
 * A reload keeps which module won the top-level key `wn`, by path or by either module's id, so the record and the api
 * agree after it: the module whose value is live is the key's owner, and the primitive that lost is recorded as the
 * primitive (#1772). Removing the module whose namespace kept the key does not bring the primitive that lost the merge
 * back (#372), and removing a module that replaced a primitive puts the earlier primitive back.
 *
 * Fixture: base `api_tests/api_test_1627_merged_proxy_owner/api` (the root module's Proxy at `owner.store.conn`, holding
 * `mark`; `owner.write.conn.fresh` creates `brandNew` on it). `api_tests/api_test_1690_new_member_fronting_proxy`:
 * `x/` lands `owner.store.conn.xw` (`write(key, value)` on the Proxy's node); `loss/` merges a primitive at
 * `owner.store` and a writer `lw` on that node; `topw/` places a namespace `wn` and `topp/` merges a primitive `wn` (5)
 * at the top of its module and a writer `pw` on that namespace; `topq/` places a primitive `wn` (7); `shadow/` merges
 * `sx` into `owner.write` and a writer `sw` on that node, and `replacer/` replaces `owner`; `callable/` merges a
 * namespace onto the function `owner.write.conn.fresh` and a writer `cw` on it. Each module is added at the api root
 * with `collision: { mode: "merge" }` unless a row says otherwise.
 *
 * @module tests/vitests/suites/permissions/permissions-new-member-fronting-proxy
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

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

/** The deny policy with and without the owner grant. */
const POLICIES = [
	["with the owner grant", DENY],
	["without the owner grant", { mode: "on", policy: "deny", rules: [] }]
];

/**
 * The instance's ownership registry.
 * @param {object} api - The composed api.
 * @returns {object} The registry.
 */
function ownershipOf(api) {
	return resolveWrapper(api.owner).____slothlet.handlers.ownership;
}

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
	describe.each([
		["the namespace first", ["topw", "topp"]],
		["the primitive first", ["topp", "topw"]]
	])("a reload of the top-level key two modules merged at, %s", (_order, order) => {
		const live = order[0];
		const reloads = [
			["by its path", (api) => api.slothlet.api.reload("wn")],
			["by the primitive's module id", (api) => api.slothlet.api.reload("topp")],
			["by the namespace's module id", (api) => api.slothlet.api.reload("topw")]
		];

		it.each(reloads)("keeps the value that kept the key when reloaded %s", async (_how, reload) => {
			await load(DENY, order);
			await reload(api);
			if (live === "topp") {
				expect(api.wn).toBe(5);
			} else {
				expect(typeof api.wn.wops.op).toBe("function");
				expect(api.wn.wops.op()).toBe("wops");
			}
		});

		it.each(reloads)("names the module whose value is live as the key's owner when reloaded %s", async (_how, reload) => {
			await load(DENY, order);
			await reload(api);
			const ownership = ownershipOf(api);
			expect(ownership.getCurrentOwner("wn")?.moduleID).toBe(live);
			// The primitive is recorded as the primitive, whether it kept the key or lost it.
			const primitive = ownership.getPathHistory("wn").find((entry) => entry.moduleID === "topp");
			expect(primitive?.value).toBe(5);
		});

		it.each(POLICIES.flatMap(([label, permissions]) => reloads.map(([how, reload]) => [`${how}, ${label}`, permissions, reload])))(
			"leaves the primitive's module creating nothing on the namespace when reloaded %s",
			async (_label, permissions, reload) => {
				await load(permissions, order);
				await reload(api);
				const answer = await api.pw.write("m", 1);
				if (live === "topp") {
					// The primitive kept the key, so the write is one on the module's own primitive: the owner grant lets
					// it through to plain JavaScript, where writing a member of a number throws, and without the grant the
					// deny policy refuses it first, as it does before the reload.
					expect(answer).toBe(permissions.owner ? "TypeError" : "PERMISSION_DENIED");
					expect(api.wn).toBe(5);
				} else {
					expect(answer).toBe("PERMISSION_DENIED");
					expect(Object.hasOwn(api.wn, "m")).toBe(false);
				}
			}
		);
	});

	it.each(POLICIES)(
		"leaves the key gone when the module whose namespace kept it is removed, without bringing back the primitive that lost, %s",
		async (_label, permissions) => {
			await load(permissions, ["topw", "topp"]);
			const removed = [];
			api.slothlet.lifecycle.on("impl:removed", (data) => removed.push(data.path.join(".")));
			await api.slothlet.api.remove("topw");
			expect("wn" in api).toBe(false);
			expect(api.wn).toBeUndefined();
			expect(removed).toEqual(["wn.wops.op"]);
			expect(ownershipOf(api).getPathHistory("wn")).toEqual([]);
		}
	);

	it.each(
		POLICIES.flatMap(([label, permissions]) => [
			["replace", label, permissions],
			["merge-replace", label, permissions]
		])
	)(
		"puts the earlier primitive back when a module that took the key with %s is removed, %s",
		async (collisionMode, _label, permissions) => {
			await load(permissions, ["topp"]);
			await api.slothlet.api.add("", path.join(FIXTURE, "topq"), { id: "topq", collision: { mode: collisionMode, force: true } });
			expect(api.wn).toBe(7);
			await api.slothlet.api.remove("topq");
			expect(api.wn).toBe(5);
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("topp");
		}
	);
});
