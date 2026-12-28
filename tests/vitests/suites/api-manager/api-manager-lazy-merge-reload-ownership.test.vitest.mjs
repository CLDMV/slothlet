/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-lazy-merge-reload-ownership.test.vitest.mjs
 *	@Date: 2026-12-22T12:57:15-08:00 (1797973035)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T09:17:07-08:00 (1798046227)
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

		// Lazy used to fire twice here: the added module's build-phase registration was transiently
		// current, and the base's late materialization became current under it. With the existing
		// nodes loaded before the build, the base registers first — as eager has it — so the added
		// module's leaf lands as the merge loss and never fires publicly (#398, #433, #2139).
		expect(events).toHaveLength(1);
		expect(typeof events[0].impl).toBe("function");
		expect(events[0].wrapper).toBeUndefined();
		const ownership = resolveWrapper(api.h.fn).____slothlet.handlers.ownership;
		expect(events[0].module).toBe(ownership.getCurrentOwner("h.fn").moduleID);
		expect(await api.h.fn()).toBe("base");
	});
});

// The file rows: a FILE in the add that collides with an existing lazy FOLDER. The build registers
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
		await api.slothlet.reload("add");
		expect(api.ping.deep).toBe(10);
	});
});

// The example from #2139: the base and the added module each carry h/box.mjs with a default object.
const exampleCase = () => {
	const dir = path.join(COLLIDE_ROOT, `example-${++collideSeq}`);
	mkdirSync(path.join(dir, "api", "h"), { recursive: true });
	mkdirSync(path.join(dir, "x", "h"), { recursive: true });
	writeFileSync(path.join(dir, "api", "h", "box.mjs"), "export default { plain: 1 };\n");
	writeFileSync(path.join(dir, "x", "h", "box.mjs"), "export default { plain: 2 };\n");
	return dir;
};

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("the #2139 example (%s, %s)", (mode, runtime) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("reads 1 before and after reload(x)", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		const dir = exampleCase();
		const xDir = path.join(dir, "x");
		api = await slothlet({ base: path.join(dir, "api"), mode, runtime, silent: true });

		await api.slothlet.api.add("h", xDir, { id: "x", collision: { mode: "merge" } });
		expect(api.h.box.plain).toBe(1);
		await api.slothlet.api.reload("x");
		expect(api.h.box.plain).toBe(1);
	});
});
