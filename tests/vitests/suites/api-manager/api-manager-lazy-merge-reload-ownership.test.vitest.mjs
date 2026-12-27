/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-lazy-merge-reload-ownership.test.vitest.mjs
 *	@Date: 2026-12-22T12:57:15-08:00 (1797973035)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:54:33-08:00 (1798088073)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression coverage for #2139: in lazy mode, `api.slothlet.api.reload(id)` of a
 * merge-mode add overwrote the base's colliding data member. The add's build phase registers the
 * added module's leaves first; the merge then force-materializes the still-unmaterialized existing
 * side inside syncWrapper, which registers the base's leaves LAST — so ownership's merge-loss rule
 * flagged the base as the loser and the added module as the standing owner, the inverse of eager
 * mode's attribution. The reload trusted that record and re-placed the added module's fresh value
 * over the base's member. Expected: merge keeps the base's member, so the value after the reload is
 * the base's in BOTH modes, and the added module's entry is the recorded merge loss.
 * @module tests/vitests/suites/api-manager/api-manager-lazy-merge-reload-ownership
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS, suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

// base/h/box.mjs exports { plain: 1 } (the merged member the base owns);
// base/h/own.mjs exports { baseOnly: "b" } (a member the added module never carries);
// base/h/fn.mjs exports a function (the colliding callable leaf the public event row reads);
// base/h/sub/deep.mjs exports 10 (under the same-named folder's nested subfolder);
// x/h/box.mjs exports { plain: 2 } (the added module's colliding member);
// x/h/extra.mjs exports a counter function (the added module's own member, re-created fresh by a reload);
// x/h/fn.mjs exports a function (the added module's colliding callable leaf);
// x/h/sub/deep.mjs exports 20 (the added module's nested member under the same-named folder).
const FIXTURE = path.resolve(TEST_DIRS.API_TEST, "../api_test_2139_lazy_merge_reload");
const BASE = path.join(FIXTURE, "base");
const XDIR = path.join(FIXTURE, "x");

/**
 * The module the path answers as: ownership's current owner. `api.slothlet.owner.get()` lists every
 * moduleID on the path's stack in registration order, so its last entry is the latest registration —
 * a merge loss included — and is not the owner the member reads as.
 * @param {object} api - The instance.
 * @param {string} apiPath - The dotted path to read the owner of.
 * @returns {string|null} The current owner's moduleID, or null when nothing owns the path.
 */
function currentOwnerOf(api, apiPath) {
	const first = apiPath.split(".")[0];
	const raw = resolveWrapper(api[first]);
	return raw?.____slothlet?.handlers?.ownership?.getCurrentOwner?.(apiPath)?.moduleID ?? null;
}

/**
 * The path's stack as `id:rank` pairs for a failure message: a `*` marks a shadowed entry, a `!` a merge
 * loss. A row that fails carries the numbers on the entries at that moment with it.
 * @param {object} api - The instance.
 * @param {string} apiPath - The dotted path.
 * @returns {string} The dump, or "empty" when nothing is registered at the path.
 */
function stackDump(api, apiPath) {
	const first = apiPath.split(".")[0];
	const raw = resolveWrapper(api[first]);
	const stack = raw?.____slothlet?.handlers?.ownership?.getPathHistory?.(apiPath) ?? [];
	return (
		stack.map((entry) => `${entry.moduleID}:${entry.rank ?? "?"}${entry.shadowedBy ? "*" : ""}${entry.isMergeLoss ? "!" : ""}`).join(",") ||
		"empty"
	);
}

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("reload(id) of a merge add keeps the base's member (%s, %s)", (mode, runtime) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("keeps the base's colliding member after reload of the added module", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });

		expect(api.h.box.plain).toBe(1);

		await api.slothlet.api.reload("x");

		// #2139: lazy re-placed the added module's fresh value (2) here, because ownership recorded
		// the base's late materialization as the merge loss. Merge keeps the base's member.
		expect(api.h.box.plain).toBe(1);
	});

	it("keeps the base's colliding member across repeated reloads", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });

		await api.slothlet.api.reload("x");
		await api.slothlet.api.reload("x");

		expect(api.h.box.plain).toBe(1);
	});

	it("records the added module as the merge loss at the colliding leaf", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });
		void api.h.box.plain;

		const ownership = resolveWrapper(api.h.box).____slothlet.handlers.ownership;
		const stack = ownership.getPathHistory("h.box.plain");
		const addedEntry = stack.find((entry) => entry.moduleID === "x");
		const baseEntry = stack.find((entry) => entry.moduleID !== "x");
		expect(addedEntry).toBeDefined();
		expect(baseEntry).toBeDefined();
		expect(baseEntry.isMergeLoss).toBe(false);
		expect(addedEntry.isMergeLoss).toBe(true);
		expect(ownership.getCurrentOwner("h.box.plain").moduleID).not.toBe("x");
	});

	it("still reloads the added module's own member with fresh code", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });

		expect(await api.h.extra()).toBe(1);
		expect(await api.h.extra()).toBe(2);

		await api.slothlet.api.reload("x");

		// The reloaded module runs again from disk: its counter starts over. This guards the fix
		// against the opposite overcorrection — the added module's own content must still reload.
		expect(await api.h.extra()).toBe(1);
	});

	it("keeps the base's own member the added module never carried", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });

		await api.slothlet.api.reload("x");

		expect(api.h.own.baseOnly).toBe("b");
	});

	it("keeps the base's member under the same-named folder's nested subfolder", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x" });

		// A folder named like the mount is built fully eager at every depth (#743), so its nested
		// subfolder's existing counterpart is one of the nodes the build collides with.
		expect(api.h.sub.deep).toBe(10);

		await api.slothlet.api.reload("x");

		expect(api.h.sub.deep).toBe(10);
	});

	it("fires one public impl:created for the colliding leaf, for the base", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const events = [];
		// Construction-time subscription: eager's own leaf fires during the cold-start build, before
		// `api.slothlet.lifecycle.on` could attach.
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			lifecycle: {
				"impl:created": (d) => {
					if (d.path.join(".") === "h.fn") events.push(d);
				}
			}
		});

		await api.slothlet.api.add("h", XDIR, { id: "x" });

		// One event, as eager: the existing nodes are loaded before the build, so the base registers
		// first and the added module's leaf lands as the merge loss, which never fires publicly
		// (#398, #433, #2139). Registered the other way round, the added module's build-phase entry
		// would be current until the base's materialization landed under it, and would fire too.
		expect(events).toHaveLength(1);
		expect(typeof events[0].impl).toBe("function");
		expect(events[0].wrapper).toBeUndefined();
		const ownership = resolveWrapper(api.h.fn).____slothlet.handlers.ownership;
		expect(events[0].module).toBe(ownership.getCurrentOwner("h.fn").moduleID);
		expect(await api.h.fn()).toBe("base");
	});
});

// A FILE in the add that collides with an existing lazy FOLDER. The build registers
// the file's leaf before the merge loads the existing folder, so ownership again records the base
// as the merge loss and the reload re-places the added module's value — in the add's transparent
// folder (h/sub.mjs), flat at the mount (sub.mjs), and inside a walked subfolder (h/sub/s2.mjs).
// Expected: merge keeps the base's member, so the value after the reload is the base's, as plain JS
// and eager mode have it. The fixtures are written at runtime so each shape gets its own layout.
const COLLIDE_ROOT = path.join(process.cwd(), "tmp", "2139-file-collision");

let collideSeq = 0;
const collideCase = (layout) => {
	const dir = path.join(COLLIDE_ROOT, `${++collideSeq}-${layout}`);
	const baseH = path.join(dir, "base", "h");
	const xH = path.join(dir, "x", "h");
	mkdirSync(path.join(baseH, "sub", "s2"), { recursive: true });
	mkdirSync(xH, { recursive: true });
	writeFileSync(path.join(baseH, "box.mjs"), "export default { plain: 1 };\n");
	writeFileSync(path.join(baseH, "sub", "deep.mjs"), "export default 10;\n");
	writeFileSync(path.join(baseH, "sub", "s2", "deep.mjs"), "export default 10;\n");
	writeFileSync(path.join(xH, "box.mjs"), "export default { plain: 2 };\n");
	if (layout === "folder") {
		// Shape 1: a file inside the transparent folder, named like the base's folder there.
		writeFileSync(path.join(xH, "sub.mjs"), "export const deep = 20;\n");
	} else if (layout === "flat") {
		// Shape 2: the same file flat at the mount's top level.
		writeFileSync(path.join(dir, "x", "sub.mjs"), "export const deep = 20;\n");
	} else {
		// Shape 3: the file inside a walked subfolder, named like the base's folder there.
		mkdirSync(path.join(xH, "sub"), { recursive: true });
		writeFileSync(path.join(xH, "sub", "s2.mjs"), "export const deep = 20;\n");
	}
	return dir;
};

afterAll(() => {
	rmSync(COLLIDE_ROOT, { recursive: true, force: true });
});

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("an add file landing on an existing lazy folder keeps the base's member (%s, %s)", (mode, runtime) => {
	let api;
	let restoreDebugOutput;

	const build = async (layout) => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = collideCase(layout);
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
	};

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("keeps the base's folder member when the add's file is inside the transparent folder", async () => {
		await build("folder");
		expect(api.h.sub.deep).toBe(10);

		await api.slothlet.api.reload("x");

		// The build registered the file's leaf (20) before the merge loaded the base's folder, so
		// ownership recorded the base as the merge loss and the reload re-placed the file's value.
		expect(api.h.sub.deep).toBe(10);
	});

	it("keeps the base's folder member when the add's file is flat at the mount", async () => {
		await build("flat");
		expect(api.h.sub.deep).toBe(10);

		await api.slothlet.api.reload("x");

		expect(api.h.sub.deep).toBe(10);
	});

	it("keeps the base's folder member when the add's file is inside a walked subfolder", async () => {
		await build("walked");
		expect(api.h.sub.s2.deep).toBe(10);

		await api.slothlet.api.reload("x");

		expect(api.h.sub.s2.deep).toBe(10);
	});

	it("records the base, not the added module, as the standing owner of the file's leaf", async () => {
		await build("folder");
		void api.h.sub.deep;

		const ownership = resolveWrapper(api.h.sub).____slothlet.handlers.ownership;
		const stack = ownership.getPathHistory("h.sub.deep");
		const addedEntry = stack.find((entry) => entry.moduleID === "x");
		const baseEntry = stack.find((entry) => entry.moduleID !== "x");
		expect(addedEntry).toBeDefined();
		expect(baseEntry).toBeDefined();
		expect(baseEntry.isMergeLoss).toBe(false);
		expect(addedEntry.isMergeLoss).toBe(true);
		expect(ownership.getCurrentOwner("h.sub.deep").moduleID).not.toBe("x");
	});

	it("fires the collided leaf's public impl:created for the base", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = collideCase("folder");
		const events = [];
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			lifecycle: {
				"impl:created": (d) => {
					if (d.path.join(".") === "h.sub.deep") events.push(d);
				}
			}
		});

		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });

		// The leaf's public event fires for the standing owner, as eager has it: the base's. Lazy used
		// to fire it for the added module instead — the build registered the file's leaf before the
		// base's folder loaded, so the file's leaf was current when the event fired (#398, #433).
		expect(events).toHaveLength(1);
		expect(events[0].module).not.toBe("x");
		expect(api.h.sub.deep).toBe(10);
	});

	it("a root-level add's file named like a base lazy root folder loads it first", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = path.join(COLLIDE_ROOT, `root-${++collideSeq}`);
		mkdirSync(path.join(dir, "base", "ping"), { recursive: true });
		mkdirSync(path.join(dir, "add"), { recursive: true });
		writeFileSync(path.join(dir, "base", "ping", "deep.mjs"), "export const deep = 10;\n");
		writeFileSync(path.join(dir, "add", "ping.mjs"), "export const deep = 20;\n");
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("", path.join(dir, "add"), { id: "add" });
		// The add's file lands at the root, named like the base's lazy root folder: the walk loads the
		// folder before the build registers the file's leaf, so the base's member stays across a reload
		// of the add, as eager has it (#2139).
		await api.slothlet.api.reload("add");
		expect(api.ping.deep).toBe(10);
	});
});

// The mount rank is a number given once, when a module's mount record is made, from a counter that only
// goes up: it never changes afterwards and is never reused, so removing an earlier module never shifts a
// later module's place and a re-added module counts as the newest. Every scenario below pins the answer
// the add order gives, in both load modes and both placement modes.
const RANK_ROOT = path.join(process.cwd(), "tmp", "2139-mount-rank");
let rankSeq = 0;
const rankCase = (name, files) => {
	const dir = path.join(RANK_ROOT, `${++rankSeq}-${name}`);
	for (const [rel, body] of Object.entries(files)) {
		const file = path.join(dir, rel);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, body);
	}
	return dir;
};

const rankMatrix = ["eager", "lazy"].flatMap((mode) => ["merge", "replace"].map((collision) => ({ mode, collision })));

afterAll(() => {
	rmSync(RANK_ROOT, { recursive: true, force: true });
});

describe.each(rankMatrix)("the mount rank never shifts when an earlier module is removed ($mode, $collision)", ({ mode, collision }) => {
	let api;
	let restoreDebugOutput;

	const build = async (dir) => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime: "async",
			silent: true,
			api: { collision: { mode: { api: collision } } }
		});
	};

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("removing two earlier modules leaves the remaining one's member where the add order put it", async () => {
		const dir = rankCase("remove-two-earlier", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/one.mjs": 'export const one = "a";\n',
			"b/two.mjs": 'export const two = "b";\n',
			"c/box.mjs": 'export const plain = "c";\n',
			"d/box.mjs": 'export const plain = "d";\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		await api.slothlet.api.add("h", path.join(dir, "c"), { id: "c" });
		await api.slothlet.api.remove("a");
		await api.slothlet.api.remove("b");
		await api.slothlet.api.add("h", path.join(dir, "d"), { id: "d" });
		// d was mounted after c: its merge loses to the leaf that was live, so c's member stays; under
		// replace d's content is what goes live. A rank taken from a list position would put d below c
		// (the removals shifted the positions) and mark c the merge loss instead. Lazy: awaiting the
		// path materializes it, which is when the registrations and the merge decision happen.
		await api.h.box;
		expect(api.h.box.plain).toBe(collision === "merge" ? "c" : "d");
		// The owner the path answers as is ownership's current owner, not the raw stack's last entry:
		// owner.get() lists every moduleID in registration order, so its last entry here is d — the
		// merge that lost — while the leaf answers as c.
		expect(currentOwnerOf(api, "h.box.plain")).toBe(collision === "merge" ? "c" : "d");
	});

	it("removing an earlier module, then loading a lazy one mounted before the last add, keeps the lazy one's member", async () => {
		const dir = rankCase("remove-then-lazy", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"e/e.mjs": 'export const e = "e";\n',
			"m/deep/deeper/box.mjs": 'export const plain = "m";\n',
			"x/x.mjs": 'export default { deep: { deeper: { box: { plain: "x" } } } };\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "e"), { id: "e" });
		await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
		await api.slothlet.api.remove("e");
		// Merge: m was mounted before x, so its member was there first — loading its still-lazy node now
		// puts its registration below x's, and x's merge registration loses to it. Lazy: the read awaits
		// the path, so the chain materializes and the registrations land before the assert.
		// Replace: x's replace took h's content off the api and e was never live, so nothing is restored
		// for either — m's member is off the api while x is mounted (CONFIGURATION.md: replace replaces
		// the value completely). Removing x hands the path back to the rollback chain's answer: m's member.
		if (collision === "replace") {
			expect(api.h.deep).toBeUndefined();
			await api.slothlet.api.remove("x");
		}
		const box = await api.h.deep.deeper.box;
		expect(box.plain).toBe("m");
	});

	it("the same after a reload(id) of the last add", async () => {
		const dir = rankCase("remove-then-lazy-reload-id", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"e/e.mjs": 'export const e = "e";\n',
			"m/deep/deeper/box.mjs": 'export const plain = "m";\n',
			"x/x.mjs": 'export default { deep: { deeper: { box: { plain: "x" } } } };\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "e"), { id: "e" });
		await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
		await api.slothlet.api.remove("e");
		// Merge: the replayed merge loses to m's member the same way. Replace: even a reload of x keeps
		// h's content replaced — m's member comes back only when x is removed.
		await api.slothlet.api.reload("x");
		if (collision === "replace") {
			expect(api.h.deep).toBeUndefined();
			await api.slothlet.api.remove("x");
		}
		const box = await api.h.deep.deeper.box;
		expect(box.plain).toBe("m");
	});

	it("the same after a full reload", async () => {
		const dir = rankCase("remove-then-lazy-full-reload", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"e/e.mjs": 'export const e = "e";\n',
			"m/deep/deeper/box.mjs": 'export const plain = "m";\n',
			"x/x.mjs": 'export default { deep: { deeper: { box: { plain: "x" } } } };\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "e"), { id: "e" });
		await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
		await api.slothlet.api.remove("e");
		// Merge: the replay re-mounts in history order, so the ranks come back in that order — m still
		// below x. Replace: the replayed replace leaves h's content replaced; removing x brings m's back.
		await api.slothlet.reload();
		if (collision === "replace") {
			expect(api.h.deep).toBeUndefined();
			await api.slothlet.api.remove("x");
		}
		const box = await api.h.deep.deeper.box;
		expect(box.plain).toBe("m");
	});

	it("adding, removing and adding the same module again makes the re-add the newest", async () => {
		const dir = rankCase("re-add-newest", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/box.mjs": 'export const plain = "a1";\n',
			"b/box.mjs": 'export const plain = "b";\n',
			"a2/box.mjs": 'export const plain = "a2";\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		await api.slothlet.api.remove("a");
		// The re-add is a new mount: a new, higher rank. Its merge loses to b's live leaf; under replace
		// its content takes the path over. Lazy: the read awaits the path, so the leaf materializes
		// first and the registrations land before the assert.
		await api.slothlet.api.add("h", path.join(dir, "a2"), { id: "a" });
		await api.h.box;
		expect(api.h.box.plain).toBe(collision === "merge" ? "b" : "a2");
	});

	it("a failed add does not keep its number: a retry after another add is the newest", async () => {
		const dir = rankCase("failed-add-retry", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/box.mjs": 'throw new Error("a fails to load");\n',
			"b/box.mjs": 'export const plain = "b";\n',
			"a2/box.mjs": 'export const plain = "a2";\n'
		});
		await build(dir);
		await expect(api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" })).rejects.toThrow();
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		// As if the failed add had never been: the retry is the newest mount, so its merge loses to b's
		// live leaf and its replace takes the path over. Lazy: the read awaits the path, so the leaf
		// materializes first and the registrations land before the asserts.
		await api.slothlet.api.add("h", path.join(dir, "a2"), { id: "a" });
		await api.h.box;
		expect(api.h.box.plain).toBe(collision === "merge" ? "b" : "a2");
		// A failed add gives its number back (dropMountRecordIfUnused), so the retry is the newest
		// registration and its entry lands LAST on the stack: owner.get()'s last entry is the retry's
		// id "a" in both collision modes. If the number were kept, the retry would rank below b and
		// sit before it, and this assert would fail. The owner the leaf answers as is b under merge
		// (the retry's merge loses to b's live leaf) and the retry itself under replace.
		expect([...(api.slothlet.owner.get("h.box.plain") ?? [])].pop()).toBe("a");
		expect(currentOwnerOf(api, "h.box.plain")).toBe(collision === "merge" ? "b" : "a");
	});

	it("a failed add with an already-mounted id keeps the old number and its place in the order", async () => {
		const dir = rankCase("failed-add-mounted-id", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"a/box.mjs": 'export const plain = "a1";\n',
			"afail/box.mjs": 'throw new Error("the re-add fails to load");\n',
			"z/box.mjs": 'export const plain = "z";\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		// The id is mounted: the failing re-add neither re-arms the record nor drops it — a mounted
		// record has its endpoint, and only a record with none goes. The old content stays live.
		await expect(api.slothlet.api.add("h", path.join(dir, "afail"), { id: "a" })).rejects.toThrow();
		await api.h.box;
		expect(api.h.box.plain).toBe("a1");
		await api.slothlet.api.add("h", path.join(dir, "z"), { id: "z" });
		await api.h.box;
		// a's number is kept: a reload of it re-registers at its own rank, before z's. A dropped
		// record would re-create it after z, whose add had moved the counter on.
		await api.slothlet.api.reload("a");
		await api.h.box;
		expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["a", "z"]);
		if (collision === "merge") {
			// Merge keeps the live leaf: a's own value stays, and a's entry is the one that answers.
			expect(currentOwnerOf(api, "h.box.plain")).toBe("a");
			expect(api.h.box.plain).toBe("a1");
		} else {
			// Replace: z's registration claimed the leaf, so its entry sits above a's, and the reload
			// keeps a's rank — z stays current, its value with it.
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("z");
			expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("z");
		}
	});

	it("two adds of the same id at once, one of which fails, leave the other its own number", async () => {
		const dir = rankCase("concurrent-same-id-fail", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"b/box.mjs": 'export const plain = "b";\n',
			"y/box.mjs": 'export const plain = "y";\n',
			"m/box.mjs": 'export const plain = "m";\n',
			"x/box.mjs": 'await globalThis.__rankSameIdGate;\nexport const plain = "x";\n',
			"xfail/box.mjs": 'throw new Error("the second add of the id fails to load");\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		await api.slothlet.api.add("h", path.join(dir, "y"), { id: "y" });
		// Both adds count themselves in on one record — the first starter makes it, the second rides
		// it — so the second's failure cannot take the number the first is still holding. The survivor
		// keeps its own number and registers before a module that mounted while it waited on its gate;
		// a dropped record would make it take the counter's number and register after that module.
		// Lazy: the read at the end materializes the path, which is when the registrations land.
		let release;
		globalThis.__rankSameIdGate = new Promise((resolve) => (release = resolve));
		try {
			const adds = [
				api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" }),
				api.slothlet.api.add("h", path.join(dir, "xfail"), { id: "x" })
			];
			await expect(adds[1]).rejects.toThrow();
			await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
			release();
			await adds[0];
		} finally {
			delete globalThis.__rankSameIdGate;
		}
		await api.h.box;
		if (collision === "merge") {
			expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["b", "y", "x", "m"]);
			expect(currentOwnerOf(api, "h.box.plain")).toBe("b");
		} else {
			// Replace: every registration claims the leaf, so the stack order is the claim order — x's
			// batch lands last (its file was gated behind m's add) and is live, its value with it.
			expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["b", "y", "m", "x"]);
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
			expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
		}
	});

	it("a full reload during an add that then fails counts out on the record the add armed", async () => {
		const dir = rankCase("reload-during-failing-add", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"x/box.mjs": 'export const plain = "x";\n',
			"x2/box.mjs": 'await globalThis.__rankReloadFailGate;\nthrow new Error("the re-add fails to load");\n',
			"b/box.mjs": 'export const plain = "b";\n'
		});
		await build(dir);
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
		// The full reload runs while the re-add waits on its gate: it replaces the ownership manager,
		// and the re-add's count-out goes to the record the re-add armed, not to a lookup by id — the
		// replacement's record for the id is not one the re-add counted itself into, and counting out
		// on it would leave it at -1. A record at -1 survives remove(x), and the id's next add keeps
		// the old number, registering before b instead of after it.
		let release;
		globalThis.__rankReloadFailGate = new Promise((resolve) => (release = resolve));
		try {
			const reAdd = api.slothlet.api.add("h", path.join(dir, "x2"), { id: "x" });
			await api.slothlet.reload();
			release();
			await expect(reAdd).rejects.toThrow();
		} finally {
			delete globalThis.__rankReloadFailGate;
		}
		await api.slothlet.api.remove("x");
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b" });
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "x" });
		await api.h.box;
		// b mounted before x's re-add, so the stack holds b, then x; under merge x's re-add is the
		// merge loss and b's leaf answers, with b's value.
		expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["b", "x"]);
		if (collision === "merge") {
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("b");
			expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("b");
		} else {
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
			expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
		}
	});

	it("the first of two same-id adds to start fails, the second keeps the batch's number, and the instance's mode decides what stays current", async () => {
		const dir = rankCase("concurrent-same-id-first-fails", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"x1/box.mjs": 'throw new Error("the first add of the id fails to load");\n',
			"x2/box.mjs": 'await globalThis.__rankBatchGate;\nexport const plain = "x2";\n',
			"m/box.mjs": 'export const plain = "m";\n'
		});
		await build(dir);
		// The first starter makes the record; the second counts itself in on it. The first one's
		// failure counts itself out and leaves the record standing — the second is still loading and
		// holds the number the batch took when it started. A record dropped at the first failure
		// would make the survivor take the counter's number and register above m. A per-call mode is
		// not honored without config.api.collision.override: the instance's mode decides — merge
		// keeps m's live leaf, replace takes x2's over.
		let release;
		globalThis.__rankBatchGate = new Promise((resolve) => (release = resolve));
		try {
			const adds = [
				api.slothlet.api.add("h", path.join(dir, "x1"), { id: "x" }),
				api.slothlet.api.add("h", path.join(dir, "x2"), { id: "x" })
			];
			await expect(adds[0]).rejects.toThrow();
			await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
			release();
			await adds[1];
		} finally {
			delete globalThis.__rankBatchGate;
		}
		await api.h.box;
		if (collision === "merge") {
			expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["x", "m"]);
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("m");
			expect(api.h.box.plain).toBe("m");
		} else {
			// Replace: x2's registration claims the leaf, so its entry sits above m's — the module
			// placed last is live, its value with it.
			expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["m", "x"]);
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
			expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x2");
		}
	});

	it("two same-id adds at once that both fail leave nothing behind: a retry afterwards takes a fresh number", async () => {
		const dir = rankCase("concurrent-same-id-both-fail", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"x1/box.mjs": 'throw new Error("the first add of the id fails to load");\n',
			"x2/box.mjs": 'await globalThis.__rankBatchGate;\nthrow new Error("the second add of the id fails to load");\n',
			"m/box.mjs": 'export const plain = "m";\n',
			"x3/box.mjs": 'export const plain = "x3";\n'
		});
		await build(dir);
		let release;
		globalThis.__rankBatchGate = new Promise((resolve) => (release = resolve));
		try {
			const adds = [
				api.slothlet.api.add("h", path.join(dir, "x1"), { id: "x" }),
				api.slothlet.api.add("h", path.join(dir, "x2"), { id: "x" })
			];
			await expect(adds[0]).rejects.toThrow();
			release();
			await expect(adds[1]).rejects.toThrow();
		} finally {
			delete globalThis.__rankBatchGate;
		}
		// Both counted themselves out: no add of the id is under way any more and nothing is mounted,
		// so the record is gone. The retry takes the counter's number, above the module mounted
		// between the batch and it. A per-call mode is not honored without config.api.collision.override:
		// the instance's mode decides — merge keeps m's live leaf, replace takes the retry's over.
		await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
		await api.slothlet.api.add("h", path.join(dir, "x3"), { id: "x" });
		await api.h.box;
		expect([...(api.slothlet.owner.get("h.box.plain") ?? [])]).toEqual(["m", "x"]);
		if (collision === "merge") {
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("m");
			expect(api.h.box.plain).toBe("m");
		} else {
			expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
			expect(api.h.box.plain).toBe("x3");
		}
	});

	it("x1 starts and fails, m lands between, x2 lands last: the leaf answers who landed first", async () => {
		const dir = rankCase("diag-first-fails-m-between", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"x1/box.mjs": 'await globalThis.__rankDiagFailGate;\nthrow new Error("x1 fails to load");\n',
			"x2/box.mjs": 'await globalThis.__rankDiagLandGate;\nexport const plain = "x2";\n',
			"m/box.mjs": 'export const plain = "m";\n'
		});
		await build(dir);
		// x1's add is invoked first (and gated, so it cannot fail before the others have started), m's
		// add lands between, x2's add is invoked third; then x1 fails and x2 lands. The live value
		// follows the landing order: m placed first keeps the leaf under merge and under the modes
		// that never place x2's content, and the claiming modes take x2's over.
		let failRelease, landRelease;
		globalThis.__rankDiagFailGate = new Promise((resolve) => (failRelease = resolve));
		globalThis.__rankDiagLandGate = new Promise((resolve) => (landRelease = resolve));
		try {
			const x1 = api.slothlet.api.add("h", path.join(dir, "x1"), { id: "x" });
			await api.slothlet.api.add("h", path.join(dir, "m"), { id: "m" });
			const x2 = api.slothlet.api.add("h", path.join(dir, "x2"), { id: "x" });
			failRelease();
			const x1Outcome = await x1.then(
				() => "resolved",
				() => "rejected"
			);
			landRelease();
			await x2.then(
				() => "resolved",
				(err) => `rejected: ${err?.message ?? err}`
			);
			expect(x1Outcome).toBe("rejected");
			await api.h.box;
			if (collision === "replace" || collision === "merge-replace") {
				expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x");
				expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("x2");
			} else {
				expect(currentOwnerOf(api, "h.box.plain"), `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("m");
				expect(api.h.box.plain, `mode ${mode} collision ${collision}: ${stackDump(api, "h.box.plain")}`).toBe("m");
			}
		} finally {
			delete globalThis.__rankDiagFailGate;
			delete globalThis.__rankDiagLandGate;
		}
	});
});

describe.each(["eager", "lazy"])("concurrent adds take their rank in the order they start ($mode)", (mode) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("the module placed first at the leaf keeps it across a reload of the one that started first", async () => {
		// The default config and an explicit api.collision.mode.api = "merge" are the same setting, so
		// the row runs both and they must answer the same.
		for (const explicit of [false, true]) {
			restoreDebugOutput?.();
			restoreDebugOutput = suppressSlothletDebugOutput();
			if (api) {
				await api.shutdown();
				api = null;
			}
			const dir = rankCase(`concurrent-adds-${explicit ? "explicit" : "default"}`, {
				"base/idx.mjs": "export const baseValue = 1;\n",
				"a/box.mjs": 'await globalThis.__rankConcurrentGateA;\nexport const plain = "a";\n',
				"b/box.mjs": 'await globalThis.__rankConcurrentGateB;\nexport const plain = "b";\n',
				"c/box.mjs": 'await globalThis.__rankConcurrentGateC;\nexport const plain = "c";\n'
			});
			api = await slothlet({
				base: path.join(dir, "base"),
				mode,
				runtime: "async",
				silent: true,
				...(explicit ? { api: { collision: { mode: { api: "merge" } } } } : {})
			});
			// Adds are not serialized: all three run at once, and a starts first and takes the first
			// number. The gates are released one at a time, each add awaited before the next gate opens:
			// releasing them all at once does NOT pin the load order — the gates are already-resolved
			// promises by the time the builds reach their file loads — while the release-await order is
			// the registration order for sure. The files load in the order b, c, a, so b is the first
			// module placed at the leaf and its value is what merge keeps there.
			const release = {};
			for (const id of ["a", "b", "c"])
				globalThis[`__rankConcurrentGate${id.toUpperCase()}`] = new Promise((resolve) => (release[id] = resolve));
			const ids = ["a", "b", "c"];
			try {
				const adds = ids.map((id) => api.slothlet.api.add("h", path.join(dir, id), { id }));
				for (const id of ["b", "c", "a"]) {
					release[id]();
					await adds[ids.indexOf(id)];
				}
			} finally {
				for (const id of ["a", "b", "c"]) delete globalThis[`__rankConcurrentGate${id.toUpperCase()}`];
			}
			// Lazy: awaiting the path materializes it, which is when the registrations and the merge
			// decision happen; the leaf then answers plain property reads.
			await api.h.box;
			// The numbers: taken when the adds started, in the start order — a=1, b=2, c=3.
			const ownership = resolveWrapper(api.h.box).____slothlet.handlers.ownership;
			const ranks = {};
			for (const entry of ownership.getPathHistory("h.box.plain")) ranks[entry.moduleID] = entry.rank;
			expect(ranks, `explicit ${explicit} mode ${mode}: ${stackDump(api, "h.box.plain")}`).toEqual({ a: 1, b: 2, c: 3 });
			// Under merge the existing value stays: b was the first that stood at the leaf, so b owns it
			// and its value is what it answers as — a started first but landed last, and the start order
			// does not move the live value.
			expect(currentOwnerOf(api, "h.box.plain"), `explicit ${explicit} mode ${mode}: ${stackDump(api, "h.box.plain")}`).toBe("b");
			expect(api.h.box.plain).toBe("b");
			await api.slothlet.api.reload("a");
			await api.h.box;
			// The reload changes nothing about the order: the leaf still answers as b, b's value with it.
			expect(currentOwnerOf(api, "h.box.plain"), `explicit ${explicit} mode ${mode} after reload: ${stackDump(api, "h.box.plain")}`).toBe(
				"b"
			);
			expect(api.h.box.plain).toBe("b");
			// The rank numbers after the reload are not asserted here: the rebuild keeps the entries'
			// numbers (the recorded stacks show no re-numbering), and what this row pins is what a user
			// sees — the value and its owner — before and after.
		}
	});
});
describe.each(["eager", "lazy"])("a replace re-registration stays the live one above a later rank ($mode)", (mode) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("a reload keeps the module's rank: the later replace stays current over the module it replaced", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = rankCase("replace-reregister", {
			"base/idx.mjs": "export const baseValue = 1;\n",
			"m1/deep/box.mjs": 'export const plain = "m1";\n',
			"m2/deep/box.mjs": 'export const plain = "m2";\n',
			"m4/deep/box.mjs": 'export const plain = "m4";\n'
		});
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
		await api.slothlet.api.add("h", path.join(dir, "m1"), { id: "m1", collision: { mode: "replace" } });
		// m2's rank sits between m1's and m4's, and its merge loses to m1's leaf.
		await api.slothlet.api.add("h", path.join(dir, "m2"), { id: "m2" });
		await api.slothlet.api.add("h", path.join(dir, "m4"), { id: "m4", collision: { mode: "replace" } });
		void api.h.deep.box;
		// A rank is given once per mount and a reload keeps it: the reload's registration is source
		// "hot-reload" and never repositions (the move-to-top of a duplicate branch is for source
		// "core" only). m4 has the higher rank, so after reload("m1") the current owner stays m4 and
		// its value is what the leaf answers as. Lazy: the read awaits the path, so the leaf
		// materializes after the reload and answers plain reads.
		await api.slothlet.api.reload("m1");
		const box = await api.h.deep.box;
		expect(box.plain).toBe("m4");
		expect(currentOwnerOf(api, "h.deep.box.plain")).toBe("m4");
	});
});

describe.each(["eager", "lazy"])("concurrent replace adds keep owner, value and the post-removal state one answer ($mode)", (mode) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	// The six orders the three gates can be released in. The adds always START in the order a, b, c,
	// so the numbers are a=1, b=2, c=3 whatever order the files then load in — and the gates are
	// released one at a time, each add awaited before the next gate opens, so the registrations (and
	// with them the replace claims) land in the release order: the last one released is the module
	// placed last, and it is live with its value; removing it hands over to the one placed before it.
	// A fixture folder per mode and order: the ESM cache would hand a later run of these files back
	// without their gate awaits, and the shape would run ungated.
	const ORDERS = [
		["a", "b", "c"],
		["a", "c", "b"],
		["b", "a", "c"],
		["b", "c", "a"],
		["c", "a", "b"],
		["c", "b", "a"]
	];

	it.each(ORDERS.map((order) => [order.join("")]))(
		"releasing the gates in the order %s answers the last one released, then the one placed before it after removing it",
		async (order) => {
			restoreDebugOutput = suppressSlothletDebugOutput();
			const dir = rankCase(`concurrent-replace-${mode}-${order}`, {
				"base/idx.mjs": "export const baseValue = 1;\n",
				"a/box.mjs": 'await globalThis.__rankOrderGateA;\nexport const plain = "a";\n',
				"b/box.mjs": 'await globalThis.__rankOrderGateB;\nexport const plain = "b";\n',
				"c/box.mjs": 'await globalThis.__rankOrderGateC;\nexport const plain = "c";\n'
			});
			api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
			const release = {};
			for (const id of ["a", "b", "c"])
				globalThis[`__rankOrderGate${id.toUpperCase()}`] = new Promise((resolve) => (release[id] = resolve));
			const ids = ["a", "b", "c"];
			try {
				// Started together, so the numbers come out in the start order; released and awaited one
				// at a time, so the placements land in the release order.
				const adds = ids.map((id) => api.slothlet.api.add("h", path.join(dir, id), { id, collision: { mode: "replace" } }));
				for (const id of order) {
					release[id]();
					await adds[ids.indexOf(id)];
				}
			} finally {
				for (const id of ["a", "b", "c"]) delete globalThis[`__rankOrderGate${id.toUpperCase()}`];
			}
			// Lazy: awaiting the path materializes it once, which is when the registrations and the replace
			// decisions happen; the leaf then answers plain property reads, after the removal too.
			await api.h.box;
			// The numbers: taken when the adds started, one per add, in the start order — a=1, b=2, c=3
			// in every cell, whatever order the files loaded in. A failure carries the numbers on the
			// entries at that moment.
			const ownership = resolveWrapper(api.h.box).____slothlet.handlers.ownership;
			const ranks = {};
			for (const entry of ownership.getPathHistory("h.box.plain")) ranks[entry.moduleID] = entry.rank;
			expect(ranks, `order ${order} mode ${mode}: ${stackDump(api, "h.box.plain")}`).toEqual({ a: 1, b: 2, c: 3 });
			const last = order[2];
			const before = order[1];
			// The last one released is placed last, and under replace it is live with its value.
			expect(currentOwnerOf(api, "h.box.plain"), `order ${order} mode ${mode} before the removal: ${stackDump(api, "h.box.plain")}`).toBe(
				last
			);
			expect(api.h.box.plain).toBe(last);
			await api.slothlet.api.remove(last);
			// Removing it hands over to the one placed before it.
			expect(currentOwnerOf(api, "h.box.plain"), `order ${order} mode ${mode} after the removal: ${stackDump(api, "h.box.plain")}`).toBe(
				before
			);
			expect(api.h.box.plain).toBe(before);
		}
	);
});
