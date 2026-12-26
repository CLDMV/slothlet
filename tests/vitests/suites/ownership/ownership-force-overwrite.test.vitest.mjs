/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-force-overwrite.test.vitest.mjs
 *	@Date: 2026-09-28T21:59:12-07:00 (1790657952)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T07:46:42-08:00 (1798213602)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression coverage (#524): after `api.slothlet.api.add(path, dir, { moduleID, forceOverwrite: true })`
 * the overwriting module's implementation is the live one at every path it overwrote, so the ownership registry
 * must record that module as the current owner of each of those paths, identically in eager and lazy mode.
 *
 * Before the fix, the registry kept the overwritten module as current owner of the overwritten leaves (eager) or
 * of the mount path and some of its namespaces (lazy): every construction-time registration used the instance's
 * default collision mode, so the overwriting module's leaves were recorded as merge losers, and in lazy mode the
 * overwritten module's forced materialization registered after the overwriting module and took the path back.
 * Anything reading the current owner (e.g. `permissions.owner`, #509) then attributed the overwriting module's
 * live code to the module it replaced.
 * @module tests/vitests/suites/ownership/ownership-force-overwrite
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { OwnershipManager } from "#handlers/ownership";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_force_overwrite_ownership");
const BASE = path.join(FIXTURES, "base"); // core/alpha.mjs: ping()
const EXT = path.join(FIXTURES, "ext"); // main.mjs: activate(); session/store.mjs: create(), destroy(); session/vault/lock.mjs: open()
const SHADOW = path.join(FIXTURES, "shadow"); // store.mjs: create(), destroy(); vault/lock.mjs: open()

/**
 * The paths the shadow module's content occupies below its mount point.
 * @type {string[]}
 */
const SHADOW_SUBPATHS = ["store", "store.create", "store.destroy", "vault", "vault.lock", "vault.lock.open"];

/**
 * Read the ownership handler behind a composed api.
 * @param {object} api - Composed api.
 * @returns {object} The instance's OwnershipManager.
 */
function ownershipOf(api) {
	return resolveWrapper(api.core).____slothlet.handlers.ownership;
}

/**
 * Map each path to its current owner's moduleID.
 * @param {object} ownership - OwnershipManager.
 * @param {string[]} paths - API paths.
 * @returns {Object<string, (string|null)>} Path → current owner moduleID.
 */
function currentOwners(ownership, paths) {
	return Object.fromEntries(paths.map((apiPath) => [apiPath, ownership.getCurrentOwner(apiPath)?.moduleID ?? null]));
}

/**
 * Call every shadow leaf under `node`, materializing it in lazy mode.
 * @param {object} node - The api node the shadow module is mounted at.
 * @returns {Promise<string[]>} The leaves' return values.
 */
async function callShadowLeaves(node) {
	return [await node.store.create(), await node.store.destroy(), await node.vault.lock.open()];
}

describe.each(getMatrixConfigs())("ownership after a forceOverwrite add (#524) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	it("records the overwriting module as current owner of every overwritten path of another added module", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
		await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });

		expect(await callShadowLeaves(api.launcher.session)).toEqual(["shadow-create", "shadow-destroy", "shadow-open"]);

		const paths = ["launcher.session", ...SHADOW_SUBPATHS.map((p) => `launcher.session.${p}`)];
		expect(currentOwners(ownershipOf(api), paths)).toEqual(Object.fromEntries(paths.map((p) => [p, "shadow"])));
		// A path the overwrite did not touch keeps its own owner.
		expect(await api.launcher.main.activate()).toBe("ext-activate");
		expect(ownershipOf(api).getCurrentOwner("launcher.main.activate")?.moduleID).toBe("launcher");
	});

	it("records the overwriting module as current owner when the overwritten leaves were already called", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
		expect([await api.launcher.session.store.create(), await api.launcher.session.vault.lock.open()]).toEqual(["ext-create", "ext-open"]);

		await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });

		expect(await callShadowLeaves(api.launcher.session)).toEqual(["shadow-create", "shadow-destroy", "shadow-open"]);

		const paths = ["launcher.session", ...SHADOW_SUBPATHS.map((p) => `launcher.session.${p}`)];
		expect(currentOwners(ownershipOf(api), paths)).toEqual(Object.fromEntries(paths.map((p) => [p, "shadow"])));
	});

	it("records the overwriting module as current owner of an overwritten base-module path", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.slothlet.api.add("core", SHADOW, { id: "shadow", collision: { force: true } });

		expect(await callShadowLeaves(api.core)).toEqual(["shadow-create", "shadow-destroy", "shadow-open"]);

		const paths = ["core", ...SHADOW_SUBPATHS.map((p) => `core.${p}`)];
		expect(currentOwners(ownershipOf(api), paths)).toEqual(Object.fromEntries(paths.map((p) => [p, "shadow"])));
	});

	it("keeps the overwriting module as current owner across a full reload", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
		await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });
		await api.slothlet.reload();

		expect(await callShadowLeaves(api.launcher.session)).toEqual(["shadow-create", "shadow-destroy", "shadow-open"]);

		const paths = ["launcher.session", ...SHADOW_SUBPATHS.map((p) => `launcher.session.${p}`)];
		expect(currentOwners(ownershipOf(api), paths)).toEqual(Object.fromEntries(paths.map((p) => [p, "shadow"])));
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER" || name === "LAZY"))(
	"placement mode bookkeeping of a rejected add (#524) > $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it.each(["skip", "warn"])("a %s-rejected re-add keeps the placement the live content was added under", async (collisionMode) => {
			api = await slothlet({ ...config, base: BASE, silent: true, api: { collision: { override: true } } });
			await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
			await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });
			await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { mode: collisionMode } });

			const ownership = ownershipOf(api);
			expect(ownership.getPlacementMode("shadow", "launcher.session.store.create")).toBe("replace");
			expect(await callShadowLeaves(api.launcher.session)).toEqual(["shadow-create", "shadow-destroy", "shadow-open"]);
			expect(ownership.getCurrentOwner("launcher.session.vault.lock.open")?.moduleID).toBe("shadow");
		});

		it("a merge re-add of the same module at the same endpoint replaces the recorded placement", async () => {
			api = await slothlet({ ...config, base: BASE, silent: true, api: { collision: { override: true } } });
			await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });
			await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { mode: "merge" } });

			expect(ownershipOf(api).getPlacementMode("shadow", "launcher.session.store")).toBeNull();
		});
	}
);

/**
 * Minimal mock slothlet sufficient for OwnershipManager.
 * @returns {object} Mock slothlet object.
 */
function makeMock() {
	return { config: {}, debug: () => {}, SlothletError, SlothletWarning };
}

describe("OwnershipManager placement modes (#524)", () => {
	it("records only replace/merge-replace and resolves the deepest covering endpoint", () => {
		const ownership = new OwnershipManager(makeMock());

		expect(ownership.setPlacementMode("mod", "a", "merge")).toBeNull();
		expect(ownership.getPlacementMode("mod", "a.b")).toBeNull();

		expect(ownership.setPlacementMode("mod", "a", "replace")).toBeNull();
		expect(ownership.setPlacementMode("mod", "a.b", "merge-replace")).toBeNull();
		expect(ownership.getPlacementMode("mod", "a")).toBe("replace");
		expect(ownership.getPlacementMode("mod", "a.x")).toBe("replace");
		expect(ownership.getPlacementMode("mod", "a.b.c")).toBe("merge-replace");
		// A sibling that merely shares a prefix is not under the endpoint.
		expect(ownership.getPlacementMode("mod", "ab")).toBeNull();
		expect(ownership.getPlacementMode("other", "a.b")).toBeNull();
		expect(ownership.getPlacementMode("mod", undefined)).toBeNull();

		// Re-recording returns the previous mode; a non-winning mode clears the endpoint.
		expect(ownership.setPlacementMode("mod", "a.b", "error")).toBe("merge-replace");
		expect(ownership.getPlacementMode("mod", "a.b.c")).toBe("replace");
		expect(ownership.setPlacementMode("mod", "a", null)).toBe("replace");
		expect(ownership.placementModes.has("mod")).toBe(false);
	});

	it("a root-level endpoint covers every path", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.setPlacementMode("mod", "", "replace");
		expect(ownership.getPlacementMode("mod", "anything.at.all")).toBe("replace");
	});

	it("unregister, markUnregistered and clear drop a module's placement modes", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.register({ moduleID: "a", apiPath: "x", value: function () {}, collisionMode: "replace" });
		ownership.setPlacementMode("a", "x", "replace");
		ownership.setPlacementMode("b", "y", "replace");
		ownership.setPlacementMode("c", "z", "replace");

		ownership.unregister("a");
		expect(ownership.getPlacementMode("a", "x")).toBeNull();
		ownership.markUnregistered("b");
		expect(ownership.getPlacementMode("b", "y")).toBeNull();
		ownership.clear();
		expect(ownership.getPlacementMode("c", "z")).toBeNull();
	});

	it.each(["replace", "merge-replace"])("registerSubtree under %s claims every path it walks", (collisionMode) => {
		const ownership = new OwnershipManager(makeMock());
		const incomingLeaf = function () {};
		// The incoming module's leaf was recorded as a merge loser against the original's, and the original
		// module's container registered after the incoming one (a lazy wrapper materialized mid-collision).
		ownership.register({ moduleID: "original", apiPath: "ns.leaf", value: function () {}, collisionMode: "merge" });
		ownership.register({ moduleID: "incoming", apiPath: "ns.leaf", value: incomingLeaf, collisionMode: "merge" });
		ownership.register({ moduleID: "incoming", apiPath: "ns", value: {}, collisionMode: "merge" });
		ownership.register({ moduleID: "original", apiPath: "ns", value: {}, collisionMode: "merge" });
		expect(ownership.getCurrentOwner("ns").moduleID).toBe("original");
		expect(ownership.getCurrentOwner("ns.leaf").moduleID).toBe("original");

		ownership.registerSubtree({ leaf: incomingLeaf }, "incoming", "ns", { collisionMode });

		expect(ownership.getCurrentOwner("ns").moduleID).toBe("incoming");
		expect(ownership.getCurrentOwner("ns.leaf").moduleID).toBe("incoming");
		expect(ownership.getCurrentValue("ns.leaf")).toBe(incomingLeaf);
	});

	it("registerSubtree without a winning mode only confirms, leaving the current owner alone", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.register({ moduleID: "original", apiPath: "ns.leaf", value: function () {}, collisionMode: "merge" });
		ownership.register({ moduleID: "incoming", apiPath: "ns.leaf", value: function () {}, collisionMode: "merge" });

		ownership.registerSubtree({ leaf: function () {} }, "incoming", "ns");

		expect(ownership.getCurrentOwner("ns.leaf").moduleID).toBe("original");
	});

	it("registerSubtree under replace claims nothing for a module whose registrations are rejected", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.register({ moduleID: "original", apiPath: "ns.leaf", value: function () {}, collisionMode: "merge" });
		ownership.markUnregistered("gone");

		ownership.registerSubtree({ leaf: function () {} }, "gone", "ns", { collisionMode: "replace" });

		expect(ownership.getPathOwnership("ns.leaf")).toEqual(new Set(["original"]));
		expect(ownership.getPathOwnership("ns")).toBeNull();
	});

	it("a claimed entry's re-land does not survive a reload's restore of a path another module owns (#2196)", () => {
		const ownership = new OwnershipManager(makeMock());
		const aLeaf = function () {};
		// b lands after a and owns the path. a's rebuild then claims the leaf (its entry takes a fresh
		// number), and the reload's restore puts the paths the rebuilt module did not own back: b stays
		// the owner, so the claim's number must not outlive the restore.
		ownership.register({ moduleID: "a", apiPath: "p.leaf", value: aLeaf, collisionMode: "replace" });
		ownership.register({ moduleID: "b", apiPath: "p.leaf", value: function () {}, collisionMode: "replace" });
		expect(ownership.getCurrentOwner("p.leaf").moduleID).toBe("b");

		const snapshot = ownership.snapshotStacks(".");
		ownership.registerSubtree({ leaf: aLeaf }, "a", "p", { collisionMode: "replace" });
		expect(ownership.getCurrentOwner("p.leaf").moduleID).toBe("a");

		ownership.restoreStacks(snapshot, new Set(["a"]));
		expect(ownership.getCurrentOwner("p.leaf").moduleID).toBe("b");
	});

	it("a re-landed mount-placed container still defers a later container merge (#2196)", () => {
		const ownership = new OwnershipManager(makeMock());
		const aNs = { leaf: function () {} };
		// a's container is placed by its mount; b's container merge loses to it (a competitor another
		// mount placed). a's content is then re-landed by a claim — the fresh number must not strip the
		// mount-placed classification, or c's container merge takes the path over that b just lost to.
		ownership.beginMountPlacement("a", "ns");
		ownership.setModuleEndpoint("a", "ns");
		ownership.register({ moduleID: "a", apiPath: "ns", value: aNs, collisionMode: "merge" });
		ownership.endMountPlacement("a");
		ownership.register({ moduleID: "b", apiPath: "ns", value: { leaf: function () {} }, collisionMode: "merge" });
		expect(ownership.getCurrentOwner("ns").moduleID).toBe("a");

		ownership.registerSubtree(aNs, "a", "ns", { collisionMode: "replace" });
		ownership.register({ moduleID: "c", apiPath: "ns", value: { leaf: function () {} }, collisionMode: "merge" });
		expect(ownership.getCurrentOwner("ns").moduleID).toBe("a");
	});

	it("a claim while another placement is open does not leak past its window (#2196)", () => {
		const ownership = new OwnershipManager(makeMock());
		const aLeaf = function () {};
		// a's mount opens (its number is taken first); b's opens after it; a's rebuild claims the shared
		// leaf while b's placement is open. The claim must not lift a's entry past b's bound, or b's
		// registration misses a in its landed-before window and — once a's settle puts a back on its own
		// number — b (unflagged, newer) answers as the owner of content a's claim made live.
		ownership.beginMountPlacement("a", "");
		ownership.register({ moduleID: "a", apiPath: "p.leaf", value: aLeaf, collisionMode: "merge" });
		ownership.beginMountPlacement("b", "");
		ownership.registerSubtree({ leaf: aLeaf }, "a", "p", { collisionMode: "replace" });
		ownership.register({ moduleID: "b", apiPath: "p.leaf", value: function () {}, collisionMode: "merge" });
		ownership.endMountPlacement("a");
		expect(ownership.getCurrentOwner("p.leaf").moduleID).toBe("a");
		ownership.endMountPlacement("b");
		expect(ownership.getCurrentOwner("p.leaf").moduleID).toBe("a");
	});

	it("a restore does not strip a number a concurrent settle assigned in its window (#2196)", () => {
		const ownership = new OwnershipManager(makeMock());
		// x's add is under way and its build registers before the placement opens, so the entry carries
		// no number; the snapshot is taken; x's placement then opens and settles the build entry on the
		// mount's number inside the window. The restore must leave that number: it is the entry's own
		// landing, not a re-land to strip.
		ownership.armMountRecord("x");
		ownership.register({ moduleID: "x", apiPath: "w.leaf", value: function () {}, collisionMode: "merge" });
		const snapshot = ownership.snapshotStacks(".");
		ownership.beginMountPlacement("x", "w");
		ownership.setModuleEndpoint("x", "w");
		ownership.endMountPlacement("x");
		ownership.restoreStacks(snapshot, new Set(["y"]));
		const history = ownership.getPathHistory("w.leaf");
		expect(history[history.length - 1].placed).toBe(0);
	});

	it("a re-landed base-load container is a competitor a later container merge loses to (#2196)", () => {
		const ownership = new OwnershipManager(makeMock());
		const aNs = { leaf: function () {} };
		// a's container is base-loaded: no mount places it, so b's container merge onto the base takes
		// the path over (the base is the fallback, never a competitor). a's content is then re-landed by
		// a claim — a re-land is itself a live placement claim, so the base-load exemption stops
		// applying and c's container merge loses to it, as b's lost to the mount-placed one.
		ownership.register({ moduleID: "a", apiPath: "ns", value: aNs, collisionMode: "merge" });
		ownership.register({ moduleID: "b", apiPath: "ns", value: { leaf: function () {} }, collisionMode: "merge" });
		expect(ownership.getCurrentOwner("ns").moduleID).toBe("b");

		ownership.registerSubtree(aNs, "a", "ns", { collisionMode: "replace" });
		ownership.register({ moduleID: "c", apiPath: "ns", value: { leaf: function () {} }, collisionMode: "merge" });
		expect(ownership.getCurrentOwner("ns").moduleID).toBe("a");
	});
});
