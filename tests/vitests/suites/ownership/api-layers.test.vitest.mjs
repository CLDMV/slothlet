/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-layers.test.vitest.mjs
 *	@Date: 2026-12-20T11:09:39-08:00 (1797793779)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:42:46-08:00 (1797806566)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The layers a key of the api keeps: the one rule for a single step, the calculation over a key's layers, and
 * the ownership stack that records them.
 * @module tests/vitests/suites/ownership/api-layers.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { OwnershipManager } from "#handlers/ownership";
import { decide, foldLayers, kindOfValue, kindOfDescriptor, standingOf } from "#helpers/api-layers";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

/**
 * A minimal slothlet the ownership manager can run on.
 * @param {string|null} [baseModuleID] - The base module's id.
 * @returns {object} The stand-in.
 */
function makeMock(baseModuleID = null) {
	return { config: {}, debug: () => {}, SlothletError, SlothletWarning, baseModuleID };
}

/**
 * One add layer.
 * @param {number} seq - Place in the order.
 * @param {string} mode - `base`, `merge`, `merge-replace` or `replace`.
 * @param {string} kind - What it brings.
 * @param {object} [extra] - Further fields.
 * @returns {object} The layer.
 */
function add(seq, mode, kind, extra = {}) {
	return { seq, mode, kind, ...extra };
}

/**
 * One write layer.
 * @param {number} seq - Place in the order.
 * @param {number|null} on - The layer the container held.
 * @param {PropertyDescriptor|null} descriptor - What was defined, `null` for a delete.
 * @returns {object} The layer.
 */
function write(seq, on, descriptor) {
	return { seq, write: true, writer: null, on, descriptor };
}

describe("decide: one step of the calculation", () => {
	const cases = [
		// held, incoming kind, mode, expected [takes, joins, replaces, call]
		["nothing", "function", "merge", [true, false, false, "incoming"]],
		["nothing", "namespace", "merge-replace", [true, false, false, "none"]],
		["nothing", "primitive", "replace", [true, false, true, "none"]],
		["primitive", "primitive", "merge", [false, false, false, "none"]],
		["primitive", "namespace", "merge", [false, false, false, "none"]],
		["primitive", "function", "merge", [true, false, false, "incoming"]],
		["null", "namespace", "merge", [false, false, false, "none"]],
		["null", "namespace", "merge-replace", [true, false, true, "none"]],
		["primitive", "primitive", "merge-replace", [true, false, true, "none"]],
		["primitive", "function", "replace", [true, false, true, "incoming"]],
		["primitive", "primitive", "write", [true, false, true, "none"]],
		["namespace", "namespace", "merge", [false, true, false, "none"]],
		["namespace", "namespace", "merge-replace", [false, true, false, "none"]],
		["namespace", "namespace", "replace", [true, false, true, "none"]],
		["namespace", "function", "merge", [false, true, false, "incoming"]],
		["namespace", "function", "merge-replace", [false, true, false, "incoming"]],
		["namespace", "function", "replace", [true, false, true, "incoming"]],
		["namespace", "primitive", "merge", [false, false, false, "none"]],
		["namespace", "primitive", "write", [true, false, true, "none"]],
		["function", "function", "merge", [false, true, false, "held"]],
		["function", "namespace", "merge", [false, true, false, "held"]],
		["function", "function", "replace", [true, false, true, "incoming"]],
		["function", "function", "write", [true, false, true, "incoming"]],
		["function", "namespace", "write", [true, false, true, "none"]],
		["function", "namespace", "merge-replace", [false, true, false, "held"]]
	];
	it.each(cases)("%s held, a %s comes under %s", (held, kind, mode, [takes, joins, replaces, call]) => {
		expect(decide(held, { kind, mode })).toEqual({ takes, joins, replaces, call });
	});

	it("merge-replace over a function: the new function takes the call and the members merge when it has members", () => {
		expect(decide("function", { kind: "function", mode: "merge-replace", members: true })).toEqual({
			takes: true,
			joins: true,
			replaces: false,
			call: "incoming"
		});
	});

	it("merge-replace over a function without members replaces it, but at the mount point itself the members stay", () => {
		expect(decide("function", { kind: "function", mode: "merge-replace", members: false })).toEqual({
			takes: true,
			joins: false,
			replaces: true,
			call: "incoming"
		});
		expect(decide("function", { kind: "function", mode: "merge-replace", members: false }, true)).toEqual({
			takes: true,
			joins: true,
			replaces: false,
			call: "incoming"
		});
	});

	it("merge-replace over a primitive replaces it, and at the mount point itself it stays", () => {
		expect(decide("primitive", { kind: "namespace", mode: "merge-replace" }).takes).toBe(true);
		expect(decide("primitive", { kind: "namespace", mode: "merge-replace" }, true).takes).toBe(false);
	});

	it("a delete leaves nothing held", () => {
		expect(decide("function", { kind: "nothing", mode: "delete" })).toEqual({ takes: false, joins: false, replaces: true, call: "none" });
	});
});

describe("kinds", () => {
	it("tells a value's kind", () => {
		expect([undefined, null, () => 1, {}, [], "a", 3, Symbol("x")].map(kindOfValue)).toEqual([
			"nothing",
			"null",
			"function",
			"namespace",
			"namespace",
			"primitive",
			"primitive",
			"primitive"
		]);
	});

	it("tells a descriptor's kind: an accessor is a leaf, a delete is nothing", () => {
		expect(kindOfDescriptor({ get() {} })).toBe("primitive");
		expect(kindOfDescriptor({ value: () => 1 })).toBe("function");
		expect(kindOfDescriptor({ value: {} })).toBe("namespace");
		expect(kindOfDescriptor(null)).toBe("nothing");
	});
});

describe("foldLayers: what a key holds", () => {
	it("holds nothing without layers", () => {
		const fold = foldLayers([]);
		expect(fold.kind).toBe("nothing");
		expect(fold.holder).toBeNull();
	});

	it("a replace takes the key and hides what came before; the holder and the floor are its", () => {
		const base = add(0, "base", "namespace");
		const replace = add(2, "replace", "namespace");
		const fold = foldLayers([replace, base]);
		expect(fold.holder).toBe(replace);
		expect(fold.floor).toBe(2);
		expect(fold.standing).toEqual([2]);
	});

	it("namespaces merge: the first stays the holder, every one stands, the last that took part owns", () => {
		const a = add(0, "base", "namespace");
		const b = add(1, "merge", "namespace");
		const c = add(2, "merge-replace", "namespace");
		const fold = foldLayers([a, b, c]);
		expect(fold.holder).toBe(a);
		expect(fold.standing).toEqual([0, 1, 2]);
		expect(fold.owner).toBe(c);
		expect(fold.kind).toBe("namespace");
	});

	it("a function arriving at a namespace gives it the call", () => {
		const a = add(0, "base", "namespace");
		const b = add(1, "merge", "function");
		const fold = foldLayers([a, b]);
		expect(fold.kind).toBe("function");
		expect(fold.call).toBe(b);
	});

	it("a merge keeps the first function's call, and a merge-replace with members takes it", () => {
		const a = add(0, "base", "function");
		const b = add(1, "merge", "function");
		expect(foldLayers([a, b]).call).toBe(a);
		const c = add(2, "merge-replace", "function", { members: true });
		const fold = foldLayers([a, b, c]);
		expect(fold.call).toBe(c);
		expect(fold.holder).toBe(c);
		expect(fold.standing).toEqual([0, 1, 2]);
	});

	it("a merge loser is on record and takes no part when a primitive holds the key", () => {
		const a = add(0, "base", "primitive");
		const b = add(1, "merge", "namespace");
		const fold = foldLayers([a, b]);
		expect(fold.holder).toBe(a);
		expect(fold.standing).toEqual([0]);
	});

	it("the layers placed before the floor handed down by a parent are hidden", () => {
		const a = add(0, "base", "namespace");
		const b = add(1, "merge", "namespace");
		expect(foldLayers([a, b], 1).standing).toEqual([1]);
	});

	it("a write replaces the value; a delete leaves nothing and hides the members below", () => {
		const a = add(0, "base", "namespace");
		const w = write(1, 0, { value: 7, writable: true });
		const fold = foldLayers([a, w]);
		expect(fold.kind).toBe("primitive");
		expect(fold.value).toBe(w);
		const d = write(2, 0, null);
		const gone = foldLayers([a, w, d]);
		expect(gone.kind).toBe("nothing");
		expect(gone.floor).toBe(2);
	});

	it("an add placed after a delete stands alone; the delete stays below it", () => {
		const a = add(0, "base", "namespace");
		const d = write(1, 0, null);
		const b = add(2, "merge", "namespace");
		const fold = foldLayers([a, d, b]);
		expect(fold.kind).toBe("namespace");
		expect(fold.standing).toEqual([2]);
		expect(fold.holder).toBe(b);
	});

	it("a write made on a value that does not stand is hidden, and shows again when the value stands", () => {
		const w = write(3, 1, { value: 5, writable: true });
		const a = add(0, "base", "namespace");
		const f = add(1, "replace", "namespace");
		const g = add(2, "replace", "namespace");
		expect(foldLayers([a, f, g, w], 0, { standing: new Set([2]) }).kind).toBe("namespace");
		expect(foldLayers([a, f, g, w], 0, { standing: new Set([1]) }).kind).toBe("primitive");
		expect(standingOf(foldLayers([a, g])).has(2)).toBe(true);
	});

	it("the place a key was last placed at orders the keys: a key replaced or written again goes last", () => {
		const a = add(0, "base", "function");
		const b = add(1, "merge-replace", "primitive");
		expect(foldLayers([a]).placed).toBe(0);
		expect(foldLayers([a, b]).placed).toBe(1);
	});

	it("null under merge keeps its place, as an add leaves it; under merge-replace it is replaced", () => {
		const a = add(0, "base", "null");
		expect(foldLayers([a, add(1, "merge", "primitive")]).holder.seq).toBe(0);
		expect(foldLayers([a, add(1, "merge-replace", "primitive")]).holder.seq).toBe(1);
	});
});

describe("OwnershipManager: the places, the children index and the writes", () => {
	it("an entry carries the place, the mode and the mount of the add that brought it", () => {
		const ownership = new OwnershipManager(makeMock());
		const { mark } = ownership.beginAdd("m1", "tree", "merge-replace");
		const entry = ownership.register({ moduleID: "m1", apiPath: "tree.x", value: () => 1, collisionMode: "merge-replace" });
		expect([entry.seq, entry.mode, entry.mount]).toEqual([mark.seq, "merge-replace", "tree"]);
		const other = ownership.register({ moduleID: "m1", apiPath: "tree.deeper.y", value: () => 1, collisionMode: "merge-replace" });
		expect(other.seq).toBe(mark.seq);
	});

	it("the base load takes place 0, mode base", () => {
		const ownership = new OwnershipManager(makeMock("base_x"));
		const entry = ownership.register({ moduleID: "base_x", apiPath: "a", value: () => 1 });
		expect([entry.seq, entry.mode, entry.mount]).toEqual([0, "base", ""]);
	});

	it("each add takes the next place; a merge under the same id keeps the old one, a replace takes a new one", () => {
		const ownership = new OwnershipManager(makeMock());
		const first = ownership.beginAdd("m1", "p", "merge").mark;
		const second = ownership.beginAdd("m2", "p", "merge").mark;
		expect(second.seq).toBeGreaterThan(first.seq);
		expect(ownership.beginAdd("m1", "p", "merge").mark.seq).toBe(first.seq);
		const again = ownership.beginAdd("m1", "p", "replace").mark;
		expect(again.seq).toBeGreaterThan(second.seq);
		expect(again.mode).toBe("replace");
	});

	it("a module registered again keeps its place under a merge and takes the new one under a replace", () => {
		const ownership = new OwnershipManager(makeMock());
		const a = ownership.beginAdd("m1", "p", "merge").mark;
		const entry = ownership.register({ moduleID: "m1", apiPath: "p.x", value: () => 1, collisionMode: "merge" });
		ownership.beginAdd("m1", "p", "merge");
		ownership.register({ moduleID: "m1", apiPath: "p.x", value: () => 2, collisionMode: "merge" });
		expect(entry.seq).toBe(a.seq);
		const b = ownership.beginAdd("m1", "p", "replace").mark;
		ownership.register({ moduleID: "m1", apiPath: "p.x", value: () => 3, collisionMode: "replace" });
		expect([entry.seq, entry.mode]).toEqual([b.seq, "replace"]);
	});

	it("an abandoned add gives its place back", () => {
		const ownership = new OwnershipManager(makeMock());
		const first = ownership.beginAdd("m1", "p", "merge");
		const second = ownership.beginAdd("m1", "p", "replace");
		ownership.restoreAdd("m1", "p", second.previous);
		expect(ownership.moduleAdds.get("m1").get("p")).toBe(first.mark);
		ownership.restoreAdd("m1", "p", first.previous);
		expect(ownership.moduleAdds.has("m1")).toBe(false);
	});

	it("keeps an index of the members under a path, through paths nothing is recorded at", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.register({ moduleID: "m1", apiPath: "a.b.c", value: () => 1 });
		ownership.register({ moduleID: "m1", apiPath: "a.d", value: () => 1 });
		expect(ownership.childPaths("").sort()).toEqual(["a"]);
		expect(ownership.childPaths("a").sort()).toEqual(["a.b", "a.d"]);
		expect(ownership.childPaths("a.b")).toEqual(["a.b.c"]);
		ownership.removePath("a.b.c", "m1");
		expect(ownership.childPaths("a")).toEqual(["a.d"]);
		ownership.removePath("a.d", "m1");
		expect(ownership.children.size).toBe(0);
	});

	it("the index goes with removeSubtree, forgetPath, unregister, clear and survives an export", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.register({ moduleID: "m1", apiPath: "a.b", value: () => 1 });
		ownership.register({ moduleID: "m1", apiPath: "a.c.d", value: () => 1 });
		ownership.removeSubtree("a.c");
		expect(ownership.childPaths("a")).toEqual(["a.b"]);
		const copy = new OwnershipManager(makeMock());
		copy.importState(ownership.exportState());
		expect(copy.childPaths("a")).toEqual(["a.b"]);
		ownership.forgetPath("a");
		expect(ownership.children.size).toBe(0);
		ownership.register({ moduleID: "m2", apiPath: "x.y", value: () => 1 });
		ownership.unregister("m2");
		expect(ownership.children.size).toBe(0);
		expect(ownership.moduleAdds.size).toBe(0);
		copy.clear();
		expect(copy.children.size).toBe(0);
	});

	it("records a write layer with its place, its writer, what it was made on and the descriptor", () => {
		const ownership = new OwnershipManager(makeMock());
		const descriptor = { value: 1, writable: true, enumerable: true, configurable: true };
		const layer = ownership.recordWrite({ container: "a", key: "x", writer: "m1", on: 4, descriptor });
		expect(layer).toMatchObject({ write: true, writer: "m1", on: 4, descriptor });
		expect(ownership.layersAt("a", "x")).toEqual([layer]);
	});

	it("a key holds at most one write per writer and value", () => {
		const ownership = new OwnershipManager(makeMock());
		for (let i = 0; i < 50; i++) ownership.recordWrite({ container: "a", key: "x", writer: null, on: 1, descriptor: { value: i } });
		expect(ownership.layersAt("a", "x")).toHaveLength(1);
		ownership.recordWrite({ container: "a", key: "x", writer: null, on: 2, descriptor: { value: 1 } });
		ownership.recordWrite({ container: "a", key: "x", writer: "m1", on: 1, descriptor: { value: 1 } });
		expect(ownership.layersAt("a", "x")).toHaveLength(3);
		// A delete by the same writer on the same value takes the place of the write.
		ownership.recordWrite({ container: "a", key: "x", writer: null, on: 1, descriptor: null });
		expect(ownership.layersAt("a", "x").filter((l) => l.writer === null && l.on === 1)).toHaveLength(1);
	});

	it("keys are not joined into a path: a symbol key and a key with a dot are their own", () => {
		const ownership = new OwnershipManager(makeMock());
		const sym = Symbol("k");
		ownership.recordWrite({ container: "a", key: sym, descriptor: { value: 1 } });
		ownership.recordWrite({ container: "a", key: "b.c", descriptor: { value: 2 } });
		ownership.recordWrite({ container: "a.b", key: "c", descriptor: { value: 3 } });
		expect(ownership.layersAt("a", sym)).toHaveLength(1);
		expect(ownership.layersAt("a", "b.c")[0].descriptor.value).toBe(2);
		expect(ownership.layersAt("a.b", "c")[0].descriptor.value).toBe(3);
	});

	it("layersAt puts the adds and the writes of a key in one order", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.beginAdd("m1", "a", "merge");
		ownership.register({ moduleID: "m1", apiPath: "a.x", value: () => 1 });
		const w = ownership.recordWrite({ container: "a", key: "x", descriptor: { value: 2 } });
		ownership.beginAdd("m2", "a", "replace");
		ownership.register({ moduleID: "m2", apiPath: "a.x", value: () => 3, collisionMode: "replace" });
		const layers = ownership.layersAt("a", "x");
		expect(layers.map((l) => l.moduleID ?? "write")).toEqual(["m1", "write", "m2"]);
		expect(layers[1]).toBe(w);
		expect(foldLayers(layers).holder.moduleID).toBe("m2");
	});

	it("clearDelete takes the delete layers off a key and leaves the writes", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.recordWrite({ container: "a", key: "x", writer: "m1", on: 1, descriptor: { value: 1 } });
		ownership.recordWrite({ container: "a", key: "x", writer: null, on: 1, descriptor: null });
		expect(ownership.clearDelete("a", "x")).toBe(1);
		expect(ownership.layersAt("a", "x")).toHaveLength(1);
		expect(ownership.clearDelete("a", "none")).toBe(0);
		expect(ownership.clearDelete("a", "x")).toBe(0);
	});

	it("dropModule takes a module's adds and writes, limited to a path when one is given", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.beginAdd("m1", "a", "merge");
		ownership.register({ moduleID: "m1", apiPath: "a.x", value: () => 1 });
		ownership.register({ moduleID: "m1", apiPath: "b.y", value: () => 1 });
		ownership.recordWrite({ container: "a.x", key: "k", writer: "m1", descriptor: { value: 1 } });
		ownership.recordWrite({ container: "b.y", key: "k", writer: "m1", descriptor: { value: 1 } });
		ownership.recordWrite({ container: "a.x", key: "k", writer: null, descriptor: { value: 1 } });
		const part = ownership.dropModule("m1", "a");
		expect(part.adds.map((a) => a.path)).toEqual(["a.x"]);
		expect(part.writes).toHaveLength(1);
		expect(ownership.getModulePaths("m1")).toEqual(["b.y"]);
		expect(ownership.layersAt("a.x", "k")).toHaveLength(1);
		ownership.dropModule("m1");
		expect(ownership.moduleToPath.has("m1")).toBe(false);
		expect(ownership.moduleAdds.has("m1")).toBe(false);
		expect(ownership.writes.has("b.y")).toBe(false);
		expect(ownership.childPaths("")).toEqual([]);
	});

	it("dropAdd takes the layers of one add and the writes made on its values", () => {
		const ownership = new OwnershipManager(makeMock());
		const { mark } = ownership.beginAdd("m1", "a", "merge");
		ownership.register({ moduleID: "m1", apiPath: "a.x", value: () => 1 });
		ownership.beginAdd("m2", "a", "merge");
		ownership.register({ moduleID: "m2", apiPath: "a.y", value: () => 1 });
		ownership.recordWrite({ container: "a.x", key: "k", on: mark.seq, descriptor: { value: 1 } });
		const dropped = ownership.dropAdd(mark.seq);
		expect(dropped.adds.map((a) => a.path)).toEqual(["a.x"]);
		expect(dropped.writes).toHaveLength(1);
		expect(ownership.getModulePaths("m2")).toEqual(["a.y"]);
		expect(ownership.moduleAdds.has("m1")).toBe(false);
	});

	it("the writes, the places and the counter survive an export and an import", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.beginAdd("m1", "a", "merge");
		ownership.register({ moduleID: "m1", apiPath: "a.x", value: () => 1 });
		const sym = Symbol("k");
		ownership.recordWrite({ container: "a", key: sym, descriptor: { value: 1 } });
		const copy = new OwnershipManager(makeMock());
		copy.importState(ownership.exportState());
		expect(copy.layersAt("a", sym)).toHaveLength(1);
		expect(copy.moduleAdds.get("m1").get("a")).toEqual(ownership.moduleAdds.get("m1").get("a"));
		expect(copy.nextSeq()).toBe(ownership.nextSeq());
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER" || name === "LAZY"))(
	"the places an add takes on an instance > $name",
	({ config }) => {
		const FIXTURES = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_force_overwrite_ownership");
		const BASE = path.join(FIXTURES, "base");
		const EXT = path.join(FIXTURES, "ext");
		const SHADOW = path.join(FIXTURES, "shadow");
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it("gives the base 0 and each add its own place, the same for every path of the add", async () => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
			await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
			await api.slothlet.api.add("launcher.session", SHADOW, { id: "shadow", collision: { force: true } });
			// A lazy leaf registers when it is first reached.
			await api.core.alpha.ping();
			await api.launcher.main.activate();
			await api.launcher.session.vault.lock.open();
			const base = ownership.getCurrentOwner("core.alpha.ping");
			expect([base.seq, base.mode, base.mount]).toEqual([0, "base", ""]);
			const launcher = ownership.getCurrentOwner("launcher.main.activate");
			expect(launcher.mode).toBe("merge");
			expect(launcher.mount).toBe("launcher");
			expect(launcher.seq).toBeGreaterThan(0);
			const shadow = ownership.getCurrentOwner("launcher.session.store");
			expect(shadow.mode).toBe("replace");
			expect(shadow.mount).toBe("launcher.session");
			expect(shadow.seq).toBeGreaterThan(launcher.seq);
			const leaf = ownership.getCurrentOwner("launcher.session.vault.lock.open");
			expect(leaf.seq).toBe(shadow.seq);
		});

		it("a rejected add leaves the module's place as it was", async () => {
			api = await slothlet({ ...config, base: BASE, silent: true, api: { collision: { override: true } } });
			const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
			await api.slothlet.api.add("launcher", EXT, { id: "launcher" });
			const before = ownership.moduleAdds.get("launcher").get("launcher");
			await api.slothlet.api.add("launcher", EXT, { id: "launcher", collision: { mode: "skip" } });
			expect(ownership.moduleAdds.get("launcher").get("launcher")).toBe(before);
		});
	}
);
