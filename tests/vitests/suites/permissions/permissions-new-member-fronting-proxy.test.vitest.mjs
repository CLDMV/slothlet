/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-new-member-fronting-proxy.test.vitest.mjs
 *	@Date: 2026-12-19T17:29:35-08:00 (1797730175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:47:20-08:00 (1797749240)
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
 * Who holds a top-level key two modules placed a value at, with a primitive on one side: under `merge` the value already
 * there keeps the key and the incoming one loses (O01), whatever either is; under `merge-replace` and `replace` the
 * incoming value takes it. The module whose value is live owns the key, before and after a reload by the path or by
 * either module's id, and each module's reader reads the key as the owner grant decides. Removing the module that lost
 * leaves the value that kept the key and its owner. Removing the one whose value kept a key it won by `merge` takes the
 * key off the api: the value that lost stays off it (#372). Removing a module that took the key with `merge-replace` or
 * `replace` puts the earlier value back, owned by its module (O14): a primitive, a namespace or object with its members,
 * or a function with none of the namespace's. Those `merge-replace` adds are forced, which replaces (O07); unforced, a
 * namespace merge-replacing a function leaves the function its slot and merges its members onto it (O09). A module whose
 * only file at `wn` is its root contributor places nothing there and owns nothing there, so creating the key is a new
 * root member to it.
 *
 * Fixture: base `api_tests/api_test_1627_merged_proxy_owner/api` (the root module's Proxy at `owner.store.conn`, holding
 * `mark`; `owner.write.conn.fresh` creates `brandNew` on it). `api_tests/api_test_1690_new_member_fronting_proxy`:
 * `x/` lands `owner.store.conn.xw` (`write(key, value)` on the Proxy's node); `loss/` merges a primitive at
 * `owner.store` and a writer `lw` on that node; `topw/` places a namespace `wn` and `topp/` merges a primitive `wn` (5)
 * at the top of its module and a writer `pw` on that namespace; `topq/` places a primitive `wn` (7); `shadow/` merges
 * `sx` into `owner.write` and a writer `sw` on that node, and `replacer/` replaces `owner`; `callable/` merges a
 * namespace onto the function `owner.write.conn.fresh` and a writer `cw` on it. `rows/` holds one module per value at
 * `wn`, each with a reader `r<id>` naming what it reads at `self.wn`: `p` (5), `q` (7), `w` (a namespace holding
 * `wops`), `f` (a function), `o` (an object holding `a`), and `d`, whose file `wn` is its root contributor and places
 * nothing at the key, with a writer `dw` setting `self.wn`. Each module is added at the api root with
 * `collision: { mode: "merge" }` unless a row says otherwise.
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

	it.each([
		["with the owner grant", DENY, "TypeError"],
		["without the owner grant", { mode: "on", policy: "deny", rules: [] }, "PERMISSION_DENIED"],
		["with the permission system off", { mode: "off" }, "TypeError"]
	])(
		"answers a write on the module's own primitive that kept the key at the top of its module as plain JavaScript does, %s",
		async (_label, permissions, answer) => {
			// The primitive merged first, so it kept the key: writing a member of a number throws in plain JavaScript, and
			// without the owner grant the deny policy refuses the write before it gets there.
			await load(permissions, ["topp", "topw"]);
			expect(api.wn).toBe(5);
			expect(await api.pw.write("m", 1)).toBe(answer);
			expect(api.wn).toBe(5);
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

/** The permission system off, and every default denied with the owner grant on. */
const HOLDER_POLICIES = [
	["permissions off", { mode: "off" }],
	["deny with the owner grant", DENY]
];

/** What each module of `rows/` places at `wn`, as its reader names it. */
const PLACED = { P: 5, Q: 7, W: "W", F: "F", O: "O", D: undefined };

/**
 * Whether reading a value at `wn` is a read of data, which the deny policy refuses to a module that does not own it;
 * a namespace or a function read off a node is traversal.
 * @param {*} placed - What the reader names.
 * @returns {boolean} True for a primitive or an object.
 */
function isData(placed) {
	return placed !== "W" && placed !== "F";
}

describe.each(CONFIGS.flatMap((config) => HOLDER_POLICIES.map(([label, permissions]) => ({ ...config, label, permissions }))))(
	"who holds a top-level key two modules placed a value at — $mode / $runtime / $label",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the root module, add the first module merged and the second under `collisionMode`, each at the api root.
		 * @param {string} first - The first module's folder under `rows/`, which is also its id.
		 * @param {string} second - The second module's.
		 * @param {string} collisionMode - The second add's collision mode.
		 * @returns {Promise<object>} The composed api.
		 */
		async function place(first, second, collisionMode) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", first.toLowerCase()), { id: first, collision: { mode: "merge" } });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", second.toLowerCase()), {
				id: second,
				collision: { mode: collisionMode, force: collisionMode !== "merge" }
			});
			return api;
		}

		/**
		 * Read `wn` through the reader of a module still loaded.
		 * @param {string} id - The module's id.
		 * @returns {Promise<*>} What the reader names.
		 */
		function readAs(id) {
			return api[`r${id.toLowerCase()}`].read();
		}

		/**
		 * Assert `holder`'s value is live at `wn` and its module owns the key, and that each module's reader reads it as
		 * the owner grant decides: the owner reads it, and under the deny policy another module reads data there only
		 * if it owns it.
		 * @param {string} holder - The module whose value is live.
		 * @param {string[]} readers - The modules whose readers read it.
		 * @returns {Promise<void>}
		 */
		async function expectHeldBy(holder, readers) {
			const placed = PLACED[holder];
			expect("wn" in api).toBe(true);
			if (placed === "W") expect(api.wn.wops.op()).toBe("wops");
			else if (placed === "O") expect(api.wn.a).toBe(1);
			else if (placed === "F") expect(api.wn()).toBe("f");
			else expect(api.wn).toBe(placed);
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe(holder);
			for (const id of readers) {
				const refused = id !== holder && permissions.mode !== "off" && isData(placed);
				expect(await readAs(id)).toBe(refused ? "PERMISSION_DENIED" : placed);
			}
		}

		/**
		 * Assert nothing holds `wn` any more.
		 * @param {string[]} readers - The modules still loaded whose readers read it.
		 * @returns {Promise<void>}
		 */
		async function expectGone(readers) {
			expect("wn" in api).toBe(false);
			expect(api.wn).toBeUndefined();
			expect(ownershipOf(api).getCurrentOwner("wn")).toBeNull();
			for (const id of readers) expect(await readAs(id)).toBe("undefined");
		}

		// Merge keeps the value already at the key and the incoming one loses (O01); merge-replace and replace take the
		// incoming value. Every pair holds a primitive, which holds no members to merge.
		const PAIRS = [
			["P", "Q"],
			["Q", "P"],
			["P", "W"],
			["W", "P"],
			["P", "F"],
			["F", "P"],
			["P", "O"],
			["O", "P"]
		];
		const CASES = ["merge", "merge-replace", "replace"].flatMap((collisionMode) =>
			PAIRS.map(([first, second]) => ({ first, second, collisionMode, holder: collisionMode === "merge" ? first : second }))
		);

		it.each(CASES)(
			"keeps $holder's value and owner at the key after $first then $second ($collisionMode), and after a reload by path and by either id",
			async ({ first, second, collisionMode, holder }) => {
				await place(first, second, collisionMode);
				await expectHeldBy(holder, [first, second]);
				await api.slothlet.api.reload("wn");
				await expectHeldBy(holder, [first, second]);
				await api.slothlet.api.reload(first);
				await expectHeldBy(holder, [first, second]);
				await api.slothlet.api.reload(second);
				await expectHeldBy(holder, [first, second]);
			}
		);

		it.each(CASES.map((row) => ({ ...row, loser: row.holder === row.first ? row.second : row.first })))(
			"leaves $holder's value and owner at the key when $loser is removed after $first then $second ($collisionMode)",
			async ({ first, second, collisionMode, holder, loser }) => {
				await place(first, second, collisionMode);
				await api.slothlet.api.remove(loser);
				await expectHeldBy(holder, [holder]);
			}
		);

		it.each(filterMerge(CASES))(
			"takes the key off the api with $holder when $holder is removed after $first then $second (merge), without bringing back the value that lost",
			async ({ first, second, holder }) => {
				await place(first, second, "merge");
				const loser = holder === first ? second : first;
				await api.slothlet.api.remove(holder);
				await expectGone([loser]);
			}
		);

		it.each(CASES.filter(({ collisionMode }) => collisionMode !== "merge"))(
			"puts $first's value back when $second, which took the key with $collisionMode, is removed",
			async ({ first, second, collisionMode }) => {
				await place(first, second, collisionMode);
				await api.slothlet.api.remove(second);
				await expectHeldBy(first, [first]);
			}
		);

		it("takes the key off the api with the namespace when a member the host wrote on it does not keep the primitive that lost", async () => {
			await place("W", "P", "merge");
			api.wn.hostMade = 1;
			expect(api.wn.hostMade).toBe(1);
			await api.slothlet.api.remove("W");
			await expectGone(["P"]);
		});

		it("keeps the primitive and its owner when a module whose root contributor is its file at the key merges after it", async () => {
			// D's file at `wn` is its root contributor, whose default function collapses onto the module's root (C23): D
			// places nothing at the key, so the primitive keeps it.
			await place("P", "D", "merge");
			await expectHeldBy("P", ["P"]);
			expect(await readAs("D")).toBe(permissions.mode === "off" ? 5 : "PERMISSION_DENIED");
			await api.slothlet.api.reload("wn");
			await expectHeldBy("P", ["P"]);
			await api.slothlet.api.remove("P");
			await expectGone(["D"]);
		});

		it("places nothing at the key and records no owner there when the module's only file at the key is its root contributor", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", "d"), { id: "D", collision: { mode: "merge" } });
			expect("wn" in api).toBe(false);
			expect(ownershipOf(api).getCurrentOwner("wn")).toBeNull();
			expect(ownershipOf(api).getPathHistory("wn")).toEqual([]);
			expect(await readAs("D")).toBe("undefined");
		});

		it("answers the module whose root contributor is its file at the key creating the key as any module added at the api root", async () => {
			// D placed nothing at `wn`, so the key is a new root member: under the deny policy the root module owns the api
			// root and D is refused, and with the permission system off the create goes through.
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", "d"), { id: "D", collision: { mode: "merge" } });
			if (permissions.mode === "off") {
				expect(await api.dw.write(9)).toBe("done");
				expect(api.wn).toBe(9);
			} else {
				expect(await api.dw.write(9)).toBe("PERMISSION_DENIED");
				expect("wn" in api).toBe(false);
				expect(ownershipOf(api).getCurrentOwner("wn")).toBeNull();
			}
		});

		it("leaves the namespace that merges after a module whose root contributor is its file at the key the key's only owner", async () => {
			await place("D", "W", "merge");
			// Nothing has loaded the namespace yet, so under lazy its first call answers once it has (awaited first).
			expect(await api.wn.wops.op()).toBe("wops");
			await expectHeldBy("W", ["W"]);
			expect(
				ownershipOf(api)
					.getPathHistory("wn")
					.map((entry) => entry.moduleID)
			).toEqual(["W"]);
		});

		it.each(["merge-replace", "replace"])(
			"puts the function back with no members of the namespace when the namespace placed over it with %s is removed",
			async (collisionMode) => {
				await place("F", "W", collisionMode);
				await api.slothlet.api.remove("W");
				await expectHeldBy("F", ["F"]);
				expect(Object.keys(api.wn)).toEqual([]);
			}
		);

		it("keeps the function's slot and merges the namespace's members onto it when the namespace merge-replaces it unforced", async () => {
			// Unforced, so the mode stays merge-replace (a forced add replaces, O07): the namespace supplies no function, so
			// the function keeps its slot and merge-replace only decides which of the members wins (O09).
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", "f"), { id: "F", collision: { mode: "merge" } });
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", "w"), { id: "W", collision: { mode: "merge-replace" } });
			expect(api.wn()).toBe("f");
			expect(api.wn.wops.op()).toBe("wops");
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
		});

		it.each([
			["by its id", "O"],
			["by its path", "wn"]
		])("keeps the namespace that replaced an object whole when the object's module is reloaded %s", async (_how, target) => {
			await place("O", "W", "replace");
			await api.slothlet.api.reload(target);
			expect(api.wn.wops.op()).toBe("wops");
			expect("a" in api.wn).toBe(false);
			expect(Object.keys(api.wn)).toEqual(["wops"]);
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("W");
		});

		it.each(["merge-replace", "replace"])(
			"keeps the namespace's members when the function it was placed over with %s is removed, with no function left to call",
			async (collisionMode) => {
				await place("F", "W", collisionMode);
				await api.slothlet.api.remove("F");
				expect(api.wn.wops.op()).toBe("wops");
				expect(Object.keys(api.wn)).toEqual(["wops"]);
				expect(typeof api.wn).toBe("function");
				expect(() => api.wn()).toThrow(expect.objectContaining({ code: "API_PATH_NOT_CALLABLE" }));
				expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("W");
			}
		);
	}
);

/**
 * The rows decided under `merge`.
 * @param {Array<{collisionMode: string}>} rows - Every row.
 * @returns {Array<{collisionMode: string}>} The merge rows.
 */
function filterMerge(rows) {
	return rows.filter((row) => row.collisionMode === "merge");
}
