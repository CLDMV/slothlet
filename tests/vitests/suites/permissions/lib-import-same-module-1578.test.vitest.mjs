/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lib-import-same-module-1578.test.vitest.mjs
 *	@Date: 2026-12-30T12:58:54-08:00 (1798664334)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T12:58:54-08:00 (1798664334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Module code imports a lib file of its own tree, whatever folder the tree composes it through.
 *
 * @description
 * Fixtures `api_test_shared_tla_order` (composed at its folder root, so its `lib/` folder is inside the tree) and
 * `api_test_1578_lib_folder_leaf`. The leaf-file import rule refuses an import of a file slothlet composes into an api
 * tree — but a lib file is a lib file by its folder's name, wherever the folder sits, so a same-module lib import is
 * one lib file importing (or being imported by) another and runs as before, at load, in a lazy leaf's load and in the
 * background materialization, on the live runtime. A file of the api tree itself stays a leaf-file import target: with
 * a lib folder composed, a leaf importing a sibling leaf is still refused with MODULE_LEAF_IMPORT_REFUSED.
 *
 * @module tests/vitests/suites/permissions/lib-import-same-module-1578
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { chain } from "../../setup/attempt.mjs";
import { makeOutcomeWithRefusal } from "../../setup/outcome.mjs";

/** The fixture composed at its folder root, so its `lib/` folder sits inside the tree. */
const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_shared_tla_order");
/** The guard fixture: a lib folder and an api folder composed together at its root. */
const GUARD = path.resolve(process.cwd(), "api_tests/api_test_1578_lib_folder_leaf");
const REFUSED = "MODULE_LEAF_IMPORT_REFUSED";

/** What the fixture's files push to the shared order, per order the host names. */
const LATE = ["shared finished", "importer reached", "importer evaluated"];

/** The refusal in a chain of causes, or null. */
const refusalOf = (error) => chain(error).find((e) => e?.code === REFUSED) ?? null;

const outcome = makeOutcomeWithRefusal(refusalOf);

/**
 * Whether a refusal names both files.
 * @param {*} refused - The refusal.
 * @param {string} importer - The end of the importer's path.
 * @param {string} leaf - The end of the leaf file's path.
 * @returns {void}
 */
function expectNames(refused, importer, leaf) {
	const message = String(refused.message).replace(/\\/g, "/");
	expect(message).toContain(importer);
	expect(message).toContain(leaf);
}

describe("Modules > a same-module lib import > live", () => {
	let api;
	const unhandled = [];

	const note = (error) => unhandled.push(error?.code ?? String(error?.message ?? error));

	beforeAll(() => {
		process.on("unhandledRejection", note);
	});

	afterAll(() => {
		process.off("unhandledRejection", note);
	});

	const options = (base, mode, extra = {}) => ({
		base,
		mode,
		runtime: "live",
		typescript: "fast",
		silent: true,
		...extra
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		expect(unhandled, "no unhandled rejection").toEqual([]);
		unhandled.length = 0;
	});

	it("imports the tree's lib files in an eager build at the folder root", async () => {
		globalThis.sharedTlaOrder = "late";
		api = await slothlet(options(FIXTURE, "eager"));
		expect(await api.mjs.api.ready.evaluated(), "the JavaScript tree's lib imports ran").toEqual(expect.arrayContaining(LATE));
		expect(await api.mts.api.ready.evaluated(), "the TypeScript tree's lib imports ran").toEqual(expect.arrayContaining(LATE));
	});

	it("imports a leaf's floating lib import in the background materialization", async () => {
		globalThis.sharedTlaOrder = "late";
		let materialized;
		const done = new Promise((resolve) => (materialized = resolve));
		api = await slothlet(options(FIXTURE, "lazy", { loader: { materialize: () => materialized() } }));
		await done;
		expect(await api.mjs.api.ready.evaluated(), "the lib import the api file started ran during the background materialization").toEqual(
			expect.arrayContaining(LATE)
		);
	});

	it("imports the tree's lib files in a lazy leaf's load", async () => {
		globalThis.sharedTlaOrder = "late";
		api = await slothlet(options(FIXTURE, "lazy"));
		expect(await api.mjs.api.ready.evaluated(), "the leaf's lib import ran as it loaded").toEqual(expect.arrayContaining(LATE));
	});

	it("still refuses a leaf file importing a leaf file with a lib folder composed", async () => {
		const built = await outcome(() => slothlet(options(GUARD, "eager")));
		expect(built.refused, "the api-tree edge is refused").toBeTruthy();
		expect(built.top).toBe("MODULE_IMPORT_FAILED");
		expectNames(built.refused, "api/second.mjs", "api/first.mjs");
	});
});
