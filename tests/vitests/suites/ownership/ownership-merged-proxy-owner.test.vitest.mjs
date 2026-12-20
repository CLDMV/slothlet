/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-merged-proxy-owner.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T14:25:00-08:00 (1797632700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module merged onto a node fronting a module's own Proxy cannot write the Proxy's members (#1627).
 *
 * @description
 * The ownership walk records a node fronting the module's own Proxy and nothing under it (#1525), so a write to one
 * of the Proxy's members climbs to the Proxy's own path. A module merged onto that node sits on the path's ownership
 * stack, and the climb answered it: the merged module could write the Proxy's members. The climb from a deeper path
 * that reaches a node fronting a Proxy answers only the module that contributed the Proxy — the owner writes, a
 * module merged onto the node and a module mounted elsewhere are refused — and the same holds after a reload and
 * after the merged module is removed. The plain-object twin beside the Proxy keeps its own registrations and answers
 * as before. A member the node's merge placed, and a member the node does not have yet, are the Proxy contributor's
 * to write as well; a module's own Proxy mounted beside the base tree answers only its contributor. Where the
 * merge placed a nearer registration, that registration answers as the nearest-ancestor rule does everywhere else:
 * the merged module writes inside the data its merge placed under the node, and the same nearer registration
 * answers the view check and the prototype-handle gate, so the merged module holds its own data member and its
 * own class's prototype as themselves. `revertSpeculativeSubtree`, mirroring the walk, does not run the Proxy's
 * traps on a rejected candidate.
 *
 * Fixture: `api_tests/api_test_1627_merged_proxy_owner` — `api/owner/store.mjs` exports the Proxy `conn`
 * (`mark`, `inner.x`) and the plain twin `plain`; `api/owner/write/` is the owner's write leaves; `merger/` is merged
 * onto `conn`, placing `own.cfg`, `own.data` and `own.Klass` under it; `merger2/` is merged onto `conn` with a
 * member colliding with the Proxy's own `mark`; `other/` is mounted beside them; `plainmerger/` is merged onto the
 * plain twin; `proxyowner/` is a module whose own Proxy is mounted beside the base tree.
 *
 * @module tests/vitests/suites/ownership/ownership-merged-proxy-owner
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { OwnershipManager } from "#handlers/ownership";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(TEST_DIRS.API_TEST, "../api_test_1627_merged_proxy_owner");
const BASE = path.join(FIXTURE, "api");
const MERGER = path.join(FIXTURE, "merger");
const MERGER2 = path.join(FIXTURE, "merger2");
const OTHER = path.join(FIXTURE, "other");
const PLAINMERGER = path.join(FIXTURE, "plainmerger");
const PROXYOWNER = path.join(FIXTURE, "proxyowner");

describe("OwnershipManager.revertSpeculativeSubtree and a module's own Proxy", () => {
	/**
	 * A mock sufficient for the manager.
	 * @returns {object} The mock.
	 */
	const makeMock = () => ({ config: {}, debug: () => {}, SlothletError, SlothletWarning });

	/**
	 * A Proxy over `{ mark }` that counts each trap.
	 * @returns {{proxy: object, traps: string[]}} The Proxy and its trap calls.
	 */
	const counting = () => {
		const traps = [];
		const proxy = new Proxy(
			{ mark: "inside" },
			{
				get: (target, prop, receiver) => (traps.push("get"), Reflect.get(target, prop, receiver)),
				has: (target, prop) => (traps.push("has"), Reflect.has(target, prop)),
				getOwnPropertyDescriptor: (target, prop) => (
					traps.push("getOwnPropertyDescriptor"),
					Reflect.getOwnPropertyDescriptor(target, prop)
				),
				ownKeys: (target) => (traps.push("ownKeys"), Reflect.ownKeys(target))
			}
		);
		return { proxy, traps };
	};

	it("reverts a rejected candidate without running the Proxy's traps", () => {
		const { proxy, traps } = counting();
		const ownership = new OwnershipManager(makeMock());
		const candidate = { conn: proxy, plain: { value: 1 } };
		// The registration the rejected candidate leaves behind: the Proxy's own path, nothing under it.
		ownership.registerSubtree(candidate, "mod", "");
		expect(traps).toEqual([]);
		ownership.revertSpeculativeSubtree(candidate, "mod", "", new Map());
		expect(traps).toEqual([]);
		// The revert still did its work: the candidate's registrations are gone, the Proxy's included.
		expect(ownership.getCurrentOwner("conn")).toBeNull();
		expect(ownership.getCurrentOwner("plain")).toBeNull();
		expect(ownership.getCurrentOwner("plain.value")).toBeNull();
	});
});

const CONFIGS = ["async", "live"].flatMap((runtime) =>
	[false, true].flatMap((hooks) => ["eager", "lazy"].map((mode) => ({ runtime, hooks, mode })))
);

describe.each(CONFIGS)("writes to a node fronting a module's own Proxy ($runtime, hooks $hooks, $mode)", ({ runtime, hooks, mode }) => {
	/** The instance under test. @type {object} */
	let api;

	beforeEach(async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on" },
			...(hooks ? { hook: { enabled: true } } : {})
		});
		await api.slothlet.api.add("other", OTHER, { id: "other" });
		await api.slothlet.api.add(["owner", "store", "conn"], MERGER, { id: "merger", collision: { mode: "merge" } });
	});

	afterEach(async () => {
		await api.slothlet.shutdown();
	});

	it("another module is refused writing the Proxy's members", async () => {
		expect(await api.other.write.conn.mark("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.other.write.conn.inner("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(api.owner.store.conn.mark).toBe("inside");
		expect(api.owner.store.conn.inner.x).toBe(1);
	});

	it("a module merged onto the node is refused writing the Proxy's members", async () => {
		expect(await api.owner.store.conn.write.conn.mark("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.store.conn.write.conn.inner("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(api.owner.store.conn.mark).toBe("inside");
		expect(api.owner.store.conn.inner.x).toBe(1);
	});

	it("the owner writes the Proxy's members", async () => {
		expect(await api.owner.write.conn.mark("owner")).toBe("owner");
		expect(await api.owner.write.conn.inner("owner")).toBe("owner");
		expect(api.owner.store.conn.mark).toBe("owner");
		expect(api.owner.store.conn.inner.x).toBe("owner");
	});

	it("the plain-object twin beside each is held the same way", async () => {
		expect(await api.other.write.plain.mark("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.other.write.plain.inner("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.store.conn.write.plain.mark("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.store.conn.write.plain.inner("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.write.plain.mark("owner")).toBe("owner");
		expect(await api.owner.write.plain.inner("owner")).toBe("owner");
		expect(api.owner.store.plain.mark).toBe("owner");
		expect(api.owner.store.plain.inner.x).toBe("owner");
	});

	it("a reload keeps the answers", async () => {
		await api.slothlet.reload();
		expect(await api.owner.write.conn.mark("owner")).toBe("owner");
		expect(await api.owner.store.conn.write.conn.mark("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.other.write.conn.mark("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
	});

	it("removing the merged module leaves the Proxy with its owner", async () => {
		expect(await api.slothlet.api.remove("merger")).toBe(true);
		// The removed module's members are gone from the node it was merged onto.
		expect(api.owner.store.conn.write).toBeUndefined();
		// The node fronting the Proxy still answers its owner's writes, and only them.
		expect(await api.owner.write.conn.mark("owner")).toBe("owner");
		expect(await api.other.write.conn.mark("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(api.owner.store.conn.mark).toBe("owner");
	});

	it("a merged module's own colliding leaf does not answer the Proxy's member", async () => {
		await api.slothlet.api.add(["owner", "store", "conn"], MERGER2, { id: "merger2", collision: { mode: "merge" } });
		// The merge composes the colliding member onto the node; the write to it is still the Proxy contributor's,
		// whatever sits registered at the member's path.
		expect(await api.owner.store.conn.write.mark("merger2")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.write.conn.mark("owner")).toBe("owner");
		expect(api.owner.store.conn.mark).toBe("owner");
	});

	it("a member the node does not have yet is the contributor's to add", async () => {
		expect(await api.owner.store.conn.write.conn.fresh("merger")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect("brandNew" in api.owner.store.conn).toBe(false);
		expect(await api.owner.write.conn.fresh("owner")).toBe("owner");
		expect(api.owner.store.conn.brandNew).toBe("owner");
	});

	it("a merged module writes inside the data its merge placed under the node", async () => {
		// The merge's registration at the placed member is nearer than the fronting node, so it answers: both the
		// member the data has and the one it does not have yet are the merged module's to write.
		expect(await api.owner.store.conn.write.own.modify("m")).toBe("m");
		expect(await api.owner.store.conn.write.own.add("m")).toBe("m");
		expect(await api.owner.store.conn.write.own.read()).toEqual({ a: "m", b: "m" });
	});

	it("another module is refused writing the data the merged module placed under the node", async () => {
		// The nearer registration answers for the merged module alone, whatever the fronting node above it answers.
		expect(await api.other.write.own.modify("m")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(await api.owner.store.conn.write.own.read()).toEqual({ a: 1 });
	});

	it("the plain-object twin answers a merged module's writes inside its own placed data as before", async () => {
		await api.slothlet.api.add(["owner", "store", "plain"], PLAINMERGER, { id: "plainmerger", collision: { mode: "merge" } });
		expect(await api.owner.store.plain.write.own.modify("m")).toBe("m");
		expect(await api.owner.store.plain.write.own.add("m")).toBe("m");
		expect(await api.owner.store.plain.write.own.read()).toEqual({ a: "m", b: "m" });
	});

	it("a merged module holds the data member its merge placed under the node as itself", async () => {
		// The view check asks the walk the same question the write gate does: the nearer registration answers, so
		// the reader that owns the member's path holds the member itself, not a per-use view.
		expect(await api.owner.store.conn.write.own.heldmap()).toBe(true);
	});

	it("a merged module holds the prototype of the class its merge placed under the node as itself", async () => {
		// The prototype-handle gate asks the walk the same question the write gate does: the nearer registration
		// answers, so the module that owns the class's path holds the prototype itself, not a handle.
		expect(await api.owner.store.conn.write.own.proto()).toBe(false);
	});

	it("a module's own Proxy answers its contributor, and only it, from another mount too", async () => {
		await api.slothlet.api.add("proxyowner", PROXYOWNER, { id: "proxyowner" });
		expect(await api.proxyowner.write.mark("owner")).toBe("owner");
		expect(await api.other.write.proxy("other")).toBe("ERR:LOOSE_SET_NOT_OWNED");
		expect(api.proxyowner.store.conn.mark).toBe("owner");
	});
});
