/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-new-member-fronting-proxy.test.vitest.mjs
 *	@Date: 2026-12-19T17:29:35-08:00 (1797730175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:18:45-08:00 (1797754725)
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
 * there keeps the key and the incoming one loses (O01), whatever either is; under `replace`, forced (O07) or set
 * with `api.collision.override`, and under `merge-replace` set the same way, the incoming value takes it. A per-call `collision.mode` is ignored without `api.collision.override`, so a forced add is a
 * `replace` whatever mode it names. The module whose value is live owns the key, before and after a reload by the path or
 * by either module's id, and each module's reader reads the key as the owner grant decides. Removing the module that
 * lost leaves the value that kept the key and its owner. Removing the one whose value kept a key it won by `merge` takes
 * the key off the api: the value that lost stays off it (#372). Removing a module that took the key by replacing puts the
 * earlier value back, owned by its module (O14): a primitive, or the node the earlier module placed, as that module had
 * it — a namespace or object with its members and the members written on it before and while it was off the api, or a
 * function with none of the namespace's. A namespace a function replaced comes back with no function to call (O09).
 * With replaces stacked, removing them in any order puts back, each time, the value of the latest module still loaded.
 * A namespace merged onto a function, by `merge` or by `merge-replace`, leaves the function its slot and adds its members
 * (O09). A module whose only file at `wn` is its root contributor places nothing there and records nothing there, at
 * the api root and at a mount, so creating the key is a new root member to it.
 *
 * Fixture: base `api_tests/api_test_1627_merged_proxy_owner/api` (the root module's Proxy at `owner.store.conn`, holding
 * `mark`; `owner.write.conn.fresh` creates `brandNew` on it). `api_tests/api_test_1690_new_member_fronting_proxy`:
 * `x/` lands `owner.store.conn.xw` (`write(key, value)` on the Proxy's node); `loss/` merges a primitive at
 * `owner.store` and a writer `lw` on that node; `topw/` places a namespace `wn` and `topp/` merges a primitive `wn` (5)
 * at the top of its module and a writer `pw` on that namespace; `topq/` places a primitive `wn` (7); `shadow/` merges
 * `sx` into `owner.write` and a writer `sw` on that node, and `replacer/` replaces `owner`; `callable/` merges a
 * namespace onto the function `owner.write.conn.fresh` and a writer `cw` on it. `rows/` holds one module per value at
 * `wn`, each with a reader `r<id>` naming what it reads at `self.wn`: `p` (5), `q` (7), `w` (a namespace holding
 * `wops`), `w2` (a namespace holding `w2ops`), `f` (a function), `o` (an object holding `a`), and `d`, whose file `wn`
 * is its root contributor and places nothing at the key, with a writer `dw` setting `self.wn`; `x` places nothing at
 * `wn` and holds a writer `xw` setting a member of `self.wn`. Each module is added at the api root with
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

	it.each(POLICIES)(
		"puts the earlier primitive back when a module that took the key with a forced replace is removed, %s",
		async (_label, permissions) => {
			// A forced add is a replace (O07).
			await load(permissions, ["topp"]);
			await api.slothlet.api.add("", path.join(FIXTURE, "topq"), { id: "topq", collision: { force: true } });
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
const PLACED = { P: 5, Q: 7, W: "W", W2: "W2", F: "F", O: "O", D: undefined };

/** What `typeof` answers for each module's value at `wn`, as in eager once loaded. */
const TYPEOF = { P: "number", Q: "number", W: "object", W2: "object", F: "function", O: "object" };

/** The collision a forced add asks for: a replace, whatever mode it would name (O07). */
const FORCED = { force: true };

/**
 * Whether reading a value at `wn` is a read of data, which the deny policy refuses to a module that does not own it;
 * a namespace or a function read off a node is traversal.
 * @param {*} placed - What the reader names.
 * @returns {boolean} True for a primitive or an object.
 */
function isData(placed) {
	return placed !== "W" && placed !== "W2" && placed !== "F";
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
		 * Load the root module, shutting down an instance the row loaded before.
		 * @param {object} [options={}] - More instance options.
		 * @returns {Promise<object>} The composed api.
		 */
		async function start(options = {}) {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, ...options });
			return api;
		}

		/**
		 * Add a module of `rows/` at the api root.
		 * @param {string} id - The module's folder under `rows/`, which is also its id.
		 * @param {object} [collision={ mode: "merge" }] - The add's collision options.
		 * @returns {Promise<void>}
		 */
		async function addRow(id, collision = { mode: "merge" }) {
			await api.slothlet.api.add("", path.join(FIXTURE, "rows", id.toLowerCase()), { id, collision });
		}

		/**
		 * Load the root module, add the first module merged and the second merged or forced, each at the api root.
		 * @param {string} first - The first module's id.
		 * @param {string} second - The second module's.
		 * @param {string} how - `"merge"`, or `"a forced replace"` for `collision: { force: true }`.
		 * @returns {Promise<object>} The composed api.
		 */
		async function place(first, second, how) {
			await start();
			await addRow(first);
			await addRow(second, how === "merge" ? { mode: "merge" } : FORCED);
			return api;
		}

		/**
		 * Load the root module with `api.collision.override` on, so a per-call `collision.mode` takes effect, add the first
		 * module merged and the second under `collisionMode`.
		 * @param {string} first - The first module's id.
		 * @param {string} second - The second module's.
		 * @param {string} collisionMode - The second add's collision mode.
		 * @returns {Promise<object>} The composed api.
		 */
		async function placeOverride(first, second, collisionMode) {
			await start({ api: { collision: { override: true } } });
			await addRow(first);
			await addRow(second, { mode: collisionMode });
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
			else if (placed === "W2") expect(api.wn.w2ops.op()).toBe("w2ops");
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

		/**
		 * Assert `api.wn` holds no function to call: the callable node a function took the place on stays callable, and a
		 * call throws (O09).
		 * @returns {void}
		 */
		function expectNoFunction() {
			expect(typeof api.wn).toBe("function");
			expect(() => api.wn()).toThrow(expect.objectContaining({ code: "API_PATH_NOT_CALLABLE" }));
		}

		// Merge keeps the value already at the key and the incoming one loses (O01); a forced add replaces (O07) and takes
		// the incoming value. Every pair holds a primitive, which holds no members to merge.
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
		const CASES = ["merge", "a forced replace"].flatMap((how) =>
			PAIRS.map(([first, second]) => ({ first, second, how, holder: how === "merge" ? first : second }))
		);

		it.each(CASES)(
			"keeps $holder's value and owner at the key after $first then $second ($how), and after a reload by path and by either id",
			async ({ first, second, how, holder }) => {
				await place(first, second, how);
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
			"leaves $holder's value and owner at the key when $loser is removed after $first then $second ($how)",
			async ({ first, second, how, holder, loser }) => {
				await place(first, second, how);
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

		it.each(CASES.filter(({ how }) => how !== "merge"))(
			"puts $first's value back when $second, which took the key with a forced replace, is removed",
			async ({ first, second, how }) => {
				await place(first, second, how);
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
			await start();
			await addRow("D");
			expect("wn" in api).toBe(false);
			expect(ownershipOf(api).getCurrentOwner("wn")).toBeNull();
			expect(ownershipOf(api).getPathHistory("wn")).toEqual([]);
			expect(await readAs("D")).toBe("undefined");
		});

		it("records nothing at the key under a mount where the module's root contributor collapses onto the mount", async () => {
			// At a mount the root contributor's function is the mount's own (C23): it is placed at `m`, nothing at `m.wn`.
			await start();
			await api.slothlet.api.add("m", path.join(FIXTURE, "rows", "d"), { id: "D" });
			expect(api.m()).toBe("d");
			expect("wn" in api.m).toBe(false);
			expect(ownershipOf(api).getCurrentOwner("m")?.moduleID).toBe("D");
			expect(ownershipOf(api).getCurrentOwner("m.wn")).toBeNull();
			expect(ownershipOf(api).getPathHistory("m.wn")).toEqual([]);
			await api.slothlet.api.remove("D");
			expect("m" in api).toBe(false);
		});

		it("answers the module whose root contributor is its file at the key creating the key as any module added at the api root", async () => {
			// D placed nothing at `wn`, so the key is a new root member: under the deny policy the root module owns the api
			// root and D is refused, and with the permission system off the create goes through.
			await start();
			await addRow("D");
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

		it("puts the function back with no members of the namespace when the namespace placed over it with a forced replace is removed", async () => {
			await place("F", "W", "a forced replace");
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
		});

		it("keeps the function's slot and merges the namespace's members onto it when the namespace merges after it", async () => {
			// The namespace supplies no function, so the function keeps its slot and the namespace's members are merged onto
			// it (O09).
			await place("F", "W", "merge");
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
			await place("O", "W", "a forced replace");
			await api.slothlet.api.reload(target);
			expect(api.wn.wops.op()).toBe("wops");
			expect("a" in api.wn).toBe(false);
			expect(Object.keys(api.wn)).toEqual(["wops"]);
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("W");
		});

		it("keeps the namespace's members when the function it was placed over with a forced replace is removed, with no function left to call", async () => {
			await place("F", "W", "a forced replace");
			await api.slothlet.api.remove("F");
			expect(api.wn.wops.op()).toBe("wops");
			expect(Object.keys(api.wn)).toEqual(["wops"]);
			expectNoFunction();
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("W");
		});

		it.each(["W", "O"])(
			"puts %s's node back with no function to call when a function that replaced it by force is removed",
			async (first) => {
				// The node that comes back is the one the earlier module placed, which holds no function (O14): its callable
				// node stays callable and a call throws, as when a namespace's only function leaves it (O09).
				await place(first, "F", "a forced replace");
				expect(api.wn()).toBe("f");
				await api.slothlet.api.remove("F");
				await expectHeldBy(first, [first]);
				expectNoFunction();
			}
		);

		const RELOADS = [
			["", async () => {}],
			[" after the replacing module is reloaded", (api) => api.slothlet.api.reload("P")],
			[" after a full reload", (api) => api.slothlet.reload()]
		];
		it.each(["W", "O", "F"].flatMap((first) => RELOADS.map(([when, reload]) => [first, when, reload])))(
			"puts %s's value back as eager has it when a primitive that replaced it by force is removed%s",
			async (first, _when, reload) => {
				await place(first, "P", "a forced replace");
				await reload(api);
				await api.slothlet.api.remove("P");
				await expectHeldBy(first, [first]);
				expect(typeof api.wn).toBe(TYPEOF[first]);
				if (first === "W") expect(Object.keys(api.wn)).toEqual(["wops"]);
			}
		);

		// Forced replaces stacked three deep: removing them in either order puts back, each time, the value of the latest
		// module still loaded.
		const STACKS = [
			["W", "P", "Q"],
			["O", "P", "Q"],
			["W", "P", "O"],
			["W", "P", "W2"],
			["O", "P", "W"],
			["W", "O", "P"]
		].flatMap((stack) => [
			{ label: stack.join(" > "), stack, order: `${stack[1]} then ${stack[2]}`, removals: [stack[1], stack[2]] },
			{ label: stack.join(" > "), stack, order: `${stack[2]} then ${stack[1]}`, removals: [stack[2], stack[1]] }
		]);

		it.each(STACKS)("puts back each value in turn when the forced replaces $label are removed, $order", async ({ stack, removals }) => {
			await start();
			await addRow(stack[0]);
			await addRow(stack[1], FORCED);
			await addRow(stack[2], FORCED);
			await expectHeldBy(stack[2], stack);
			const left = [...stack];
			for (const id of removals) {
				await api.slothlet.api.remove(id);
				left.splice(left.indexOf(id), 1);
				const holder = left[left.length - 1];
				await expectHeldBy(holder, left);
				expect(typeof api.wn).toBe(TYPEOF[holder]);
			}
		});

		it("drops the node it would put back when the module that placed it is removed first", async () => {
			await place("W", "P", "a forced replace");
			await api.slothlet.api.remove("W");
			await expectHeldBy("P", ["P"]);
			const { replacedNodes } = resolveWrapper(api.owner).____slothlet.handlers.apiManager.state;
			expect([...replacedNodes.values()].flat()).toEqual([]);
			await api.slothlet.api.remove("P");
			await expectGone([]);
		});

		// The members written on the node the earlier module placed are its own: written before the replace, and on a
		// reference to it while it was off the api, through a reload of its module too.
		it.each(
			["W", "O", "F"].flatMap((first) => [
				[first, ""],
				[first, ", reloaded while it was off the api"]
			])
		)("keeps the members written on %s's value when a primitive that replaced it by force is removed%s", async (first, reloaded) => {
			await start();
			await addRow(first);
			const held = api.wn;
			held.pre = 1;
			await addRow("P", FORCED);
			expect(api.wn).toBe(5);
			held.mid = 2;
			if (reloaded) await api.slothlet.api.reload(first);
			await api.slothlet.api.remove("P");
			await expectHeldBy(first, [first]);
			expect(api.wn.pre).toBe(1);
			expect(api.wn.mid).toBe(2);
			expect(held.pre).toBe(1);
			expect(held.mid).toBe(2);
		});

		it.each(["F", "O"])(
			"puts W's own members back and lets the members written on the replacing value leave with it when %s, which replaced W's namespace by force, is removed",
			async (over) => {
				// The namespace stays at the key holding the replacing value, so what is written on it meanwhile is written on
				// that value.
				await start();
				await addRow("W");
				const held = api.wn;
				held.pre = 1;
				held.kept = { z: 1 };
				await addRow(over, FORCED);
				api.wn.during = 3;
				api.wn.duringObject = { y: 1 };
				await api.slothlet.api.remove(over);
				await expectHeldBy("W", ["W"]);
				expect(api.wn.pre).toBe(1);
				expect(api.wn.kept.z).toBe(1);
				expect("during" in api.wn).toBe(false);
				expect("duringObject" in api.wn).toBe(false);
			}
		);

		it("leaves a member another module wrote on W's namespace off it when that module is removed while a primitive holds the key", async () => {
			// X created the member, so it is X's and goes with X, even off the api; under the deny policy W's namespace is
			// W's to create members on, and X is refused.
			await start();
			await addRow("W");
			await addRow("X");
			const answer = await api.xw.write("made", 1);
			expect(answer).toBe(permissions.mode === "off" ? "done" : "PERMISSION_DENIED");
			await addRow("P", FORCED);
			await api.slothlet.api.remove("X");
			await api.slothlet.api.remove("P");
			await expectHeldBy("W", ["W"]);
			expect("made" in api.wn).toBe(false);
		});

		// Collision modes set with `api.collision.override`, so a per-call mode takes effect: with a primitive on one side,
		// `merge-replace` and `replace` both give the incoming value the key (a primitive holds no members to merge).
		const OVERRIDE_CASES = ["merge-replace", "replace"].flatMap((collisionMode) =>
			PAIRS.map(([first, second]) => ({ first, second, collisionMode }))
		);

		it.each(OVERRIDE_CASES)(
			"gives $second the key after $first then $second ($collisionMode, set with the override), and keeps it when $first is removed",
			async ({ first, second, collisionMode }) => {
				await placeOverride(first, second, collisionMode);
				await expectHeldBy(second, [first, second]);
				await api.slothlet.api.remove(first);
				await expectHeldBy(second, [second]);
			}
		);

		it.each(OVERRIDE_CASES)(
			"puts $first's value back when $second, which took the key with $collisionMode set with the override, is removed",
			async ({ first, second, collisionMode }) => {
				await placeOverride(first, second, collisionMode);
				await api.slothlet.api.remove(second);
				await expectHeldBy(first, [first]);
			}
		);

		it("replaces the function with the namespace under replace set with the override, and gives each back in either order", async () => {
			await placeOverride("F", "W", "replace");
			await expectHeldBy("W", ["W"]);
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
			await placeOverride("F", "W", "replace");
			await api.slothlet.api.remove("F");
			await expectHeldBy("W", ["W"]);
			expectNoFunction();
		});

		it("replaces the namespace with the function under replace set with the override, and gives each back in either order", async () => {
			await placeOverride("W", "F", "replace");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
			await api.slothlet.api.remove("F");
			await expectHeldBy("W", ["W"]);
			expectNoFunction();
			await placeOverride("W", "F", "replace");
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
		});

		it("keeps the function's slot and adds the namespace's members when the namespace merge-replaces it, set with the override", async () => {
			// The namespace supplies no function, so merge-replace only decides which members win (O09).
			await placeOverride("F", "W", "merge-replace");
			expect(api.wn()).toBe("f");
			expect(api.wn.wops.op()).toBe("wops");
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
			await placeOverride("F", "W", "merge-replace");
			await api.slothlet.api.remove("F");
			expect(api.wn.wops.op()).toBe("wops");
			expectNoFunction();
			expect(ownershipOf(api).getCurrentOwner("wn")?.moduleID).toBe("W");
		});

		it("makes the namespace callable with the function that merge-replaces it, set with the override, and gives each back in either order", async () => {
			// A later module supplying the function for a plain namespace makes it callable and keeps every member (O09).
			await placeOverride("W", "F", "merge-replace");
			expect(api.wn()).toBe("f");
			expect(api.wn.wops.op()).toBe("wops");
			await api.slothlet.api.remove("F");
			await expectHeldBy("W", ["W"]);
			expectNoFunction();
			await placeOverride("W", "F", "merge-replace");
			await api.slothlet.api.remove("W");
			await expectHeldBy("F", ["F"]);
			expect(Object.keys(api.wn)).toEqual([]);
		});
	}
);

/**
 * The rows decided under `merge`.
 * @param {Array<{how: string}>} rows - Every row.
 * @returns {Array<{how: string}>} The merge rows.
 */
function filterMerge(rows) {
	return rows.filter((row) => row.how === "merge");
}
