/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-self-named-folder-default.test.vitest.mjs
 *	@Date: 2026-12-10T05:13:04-08:00 (1796908384)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T05:21:14-08:00 (1796908874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A loaded self-named folder with one file reads as eager builds it (#1282).
 *
 * @description
 * A folder whose only file is named after it and exports a named function that is also its default
 * (`export function helper() {}` beside `export default helper`) composes in eager mode as the folder's
 * own function with `helper` attached, so the loaded node reads `helper` as itself. Lazy mode's
 * single-file materializer skipped the named export that is the default, and the loaded folder came out
 * without the member: `Object.keys()` empty, `helper` undefined, the node a function instead of a
 * namespace. The materializer attaches it now, as eager's flatten composes its content, and the rows
 * pin the loaded surface eager gives, in both runtimes. An await of the node — a reference read before
 * the load as much as one read after it — settles to the node itself, as eager's await does, and lists
 * nothing of the load's own bookkeeping (#1289).
 *
 * Fixtures:
 * ```
 * api_test_self_named_folder_solo/ns/e/e.mjs   → helper + default helper (the #1282 shape)
 * api_test_self_named_folder_sib/ns/w/w.mjs    → the same shape beside a sibling file (the control)
 * api_test_self_named_folder_sib/ns/w/other.mjs
 * ```
 *
 * @module tests/vitests/suites/lazy/lazy-self-named-folder-default
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

describe.each(getMatrixConfigs())("a solo self-named folder whose named export is the default (#1282) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("reads the named export as the node itself after the load", async () => {
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SOLO });
		// The load: a no-op in eager mode, the folder's lazy load here.
		await api.ns.e;
		// The fresh read after the load is what a reader holds from then on.
		const node = api.ns.e;
		expect(Object.keys(node)).toEqual(["helper"]);
		expect(typeof node.helper).toBe("function");
		expect(node.helper).toBe(node);
		expect(node.helper()).toBe(1);
		expect(api.slothlet.node(node)?.type).toBe("namespace");
	});

	it("a fresh read awaits to the node itself", async () => {
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SOLO });
		await api.ns.e;
		const node = api.ns.e;
		const awaited = await node;
		expect(awaited).toBe(node);
		expect(awaited.helper).toBe(awaited);
		expect(Object.keys(awaited)).toEqual(["helper"]);
	});

	it("reads the same beside a sibling file", async () => {
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SIB });
		await api.ns.w;
		const node = api.ns.w;
		expect(Object.keys(node)).toEqual(["helper", "other"]);
		expect(typeof node.helper).toBe("function");
		expect(node.helper).toBe(node);
		expect(node.helper()).toBe(1);
		expect(node.other()).toBe("other");
		expect(api.slothlet.node(node)?.type).toBe("namespace");
	});

	it("a reference captured before the load reads as eager's does once it settles", async () => {
		// Eager has no state between the build and the read, so the reference a reader captured before
		// the load is the node there, and the load changes nothing about it. Lazy's stand-in for the
		// member settles to the node the same way (#1282, #1289): what the reference answers once it
		// settles is what the node answers, and `helper` is the node itself.
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SOLO });
		const ref = api.ns.e;
		const awaited = await ref;
		const fresh = api.ns.e;
		expect(awaited).toBe(fresh);
		expect(awaited.helper).toBe(awaited);
		expect(Object.keys(awaited)).toEqual(["helper"]);
	});

	it("a non-self-named folder reads as eager's does", async () => {
		// The control: a folder whose only file is named differently composes the same way, and awaits
		// to the node itself from a reference read before the load as much as one read after it.
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SIB });
		const ref = api.ns.g;
		const awaited = await ref;
		const fresh = api.ns.g;
		expect(awaited).toBe(fresh);
		expect(Object.keys(awaited)).toEqual(["helper"]);
		expect(awaited.helper).toBe(awaited);
		expect(awaited.helper()).toBe(1);
		expect(api.slothlet.node(awaited)?.type).toBe("namespace");
	});

	it("lists nothing of the load's own on an awaited node", async () => {
		// #1289: the load's bookkeeping (`____childFilePaths` and its like) never shows on anything an
		// await returns — a stale reference (the load happens on its await) and the fresh read after it,
		// the solo folder and the two controls.
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SOLO });
		const sib = await slothlet({ ...config, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_SIB });
		try {
			const staleE = api.ns.e;
			const staleW = sib.ns.w;
			const staleG = sib.ns.g;
			const awaitedE = await staleE;
			const awaitedW = await staleW;
			const awaitedG = await staleG;
			for (const node of [awaitedE, api.ns.e, awaitedW, awaitedG]) {
				expect(Object.getOwnPropertyNames(node).filter((key) => key.startsWith("_"))).toEqual([]);
			}
		} finally {
			await sib.shutdown();
		}
	});
});
