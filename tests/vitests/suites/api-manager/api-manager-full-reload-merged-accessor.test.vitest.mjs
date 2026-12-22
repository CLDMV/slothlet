/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-full-reload-merged-accessor.test.vitest.mjs
 *	@Date: 2026-12-22T14:00:24-08:00 (1797976824)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:16:59-08:00 (1797977819)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression coverage for #2138: a full reload (`api.slothlet.api.reload()`) dropped
 * the accessor members a merge add put on a node. The base module's reload replaces the shared
 * node's content with its own fresh build, and the members the added module merged onto the node
 * survive only through the custom-property carry — which reads every member it carries as a VALUE
 * and deliberately never touches an accessor (reading one runs the module's getter). The accessor
 * was therefore wiped with the rest of the old content and never restored, while the added
 * module's data members came back. Expected: after a full reload the node has the same members it
 * had before, the accessor among them, still an accessor and still answering through its getter.
 * @module tests/vitests/suites/api-manager/api-manager-full-reload-merged-accessor
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

// base/h/box.mjs exports { plain: 1 } (the base's member);
// x/h/box.mjs exports { xonly: 3, get me() { return this.xonly; } } — the added module's data
// member and its accessor, merged onto the base's node.
const FIXTURE = path.resolve(TEST_DIRS.API_TEST, "../api_test_2138_full_reload_merge_accessor");
const BASE = path.join(FIXTURE, "base");
const XDIR = path.join(FIXTURE, "x");

describe.each([
	["eager", "async", "merge"],
	["eager", "async", "merge-replace"],
	["eager", "async", "replace"],
	["eager", "live", "merge"],
	["eager", "live", "merge-replace"],
	["eager", "live", "replace"],
	["lazy", "async", "merge"],
	["lazy", "async", "merge-replace"],
	["lazy", "async", "replace"],
	["lazy", "live", "merge"],
	["lazy", "live", "merge-replace"],
	["lazy", "live", "replace"]
])("full reload keeps a merged accessor (%s, %s, %s)", (mode, runtime, collision) => {
	let api;
	let restoreDebugOutput;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
		restoreDebugOutput = undefined;
	});

	it("still lists the accessor member after a full reload", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);

		await api.slothlet.api.reload();

		// #2138: the accessor was the one member the carry dropped.
		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);
	});

	it("answers the accessor through its getter after a full reload", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		expect(api.h.box.me).toBe(3);

		await api.slothlet.api.reload();

		expect(api.h.box.me).toBe(3);
		// Still an accessor, not the value its getter returned at collect time: the descriptor
		// carries the module's own getter (and no setter — the module wrote a getter-only one), so a
		// later write to xonly is what the getter answers.
		const described = Object.getOwnPropertyDescriptor(api.h.box, "me");
		expect(typeof described.get).toBe("function");
		expect(described.set).toBeUndefined();
	});

	it("keeps the data members the reload's module does not provide", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		await api.slothlet.api.reload();

		expect(api.h.box.plain).toBe(1);
		expect(api.h.box.xonly).toBe(3);
	});

	it("keeps the accessor across a selective reload of the added module", async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.api.add("h", XDIR, { id: "x", collision: { mode: collision } });

		await api.slothlet.api.reload("x");

		expect(Object.keys(api.h.box).sort()).toEqual(["me", "plain", "xonly"]);
		expect(api.h.box.me).toBe(3);
	});
});
