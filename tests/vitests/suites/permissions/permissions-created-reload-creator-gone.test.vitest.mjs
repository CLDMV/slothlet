/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-created-reload-creator-gone.test.vitest.mjs
 *	@Date: 2026-11-30T12:55:09-08:00 (1796072109)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T13:01:43-08:00 (1796072503)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a module created at runtime, kept by a full reload, when the module that created it is gone
 * (#707, #888).
 *
 * @description
 * Fixture `api_tests/api_test_write_created`, copied to a scratch folder so its files can change: `A` (`a/`, with
 * `peer`) and `B` (`b/`, with `maker`) are mounted at `p`. `maker` creates `p.made`, then the reload runs with `maker`'s
 * file deleted, or with `B` removed first. A member kept by the reload stays its creator's: another module neither
 * replaces it nor takes it over by mounting a file of its own where `maker` was.
 * @module tests/vitests/suites/permissions/permissions-created-reload-creator-gone
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import path from "node:path";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const BASE = path.join(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "api");
const DENY_OWNER = { policy: "deny", owner: true };

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a created member kept by a full reload, its creator gone — $mode / $runtime", ({ mode, runtime }) => {
	let api;
	let root;

	beforeEach(() => {
		root = makeTestTmpDirSync("created-reload-creator-gone");
		cpSync(TEST_DIRS.API_TEST_WRITE_CREATED, root, { recursive: true });
	});

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load the base module, mount `A` then `B` at `p`, and have `maker` create `p.made`.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, diagnostics: true, permissions: DENY_OWNER });
		await api.slothlet.api.add("p", path.join(root, "a"), { id: "A" });
		await api.slothlet.api.add("p", path.join(root, "b"), { id: "B" });
		expect(api.p.maker.create("mount", "value")).toBe("done");
		return api;
	}

	/**
	 * Who owns `p.made`, as the diagnostics report it.
	 * @returns {string[]} The owners.
	 */
	const ownersOfMade = () => [...(api.slothlet.diag.owner.get("p.made") ?? [])];

	it("keeps the member, owned by its creator, when the creator's file is gone", async () => {
		await load();
		rmSync(path.join(root, "b", "maker.mjs"));
		await api.slothlet.reload();
		expect(api.p.maker).toBeUndefined();
		expect(api.p.made).toBe(1);
		expect(ownersOfMade()).toEqual(["B"]);
		expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade("mount"))).toBe("PERMISSION_DENIED");
		expect(api.p.made).toBe(1);
	});

	it("leaves the member to no new file mounted where the creator's was", async () => {
		await load();
		rmSync(path.join(root, "b", "maker.mjs"));
		await api.slothlet.reload();
		mkdirSync(path.join(root, "c"), { recursive: true });
		cpSync(path.join(TEST_DIRS.API_TEST_WRITE_CREATED, "b", "maker.mjs"), path.join(root, "c", "maker.mjs"));
		await api.slothlet.api.add("p", path.join(root, "c"), { id: "C" });
		expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.replaceMade("mount"))).toBe("PERMISSION_DENIED");
		expect(api.p.made).toBe(1);
		expect(ownersOfMade()).toEqual(["B"]);
	});

	it("gives the member back to its creator when the creator's file returns", async () => {
		await load();
		rmSync(path.join(root, "b", "maker.mjs"));
		await api.slothlet.reload();
		cpSync(path.join(TEST_DIRS.API_TEST_WRITE_CREATED, "b", "maker.mjs"), path.join(root, "b", "maker.mjs"));
		await api.slothlet.reload();
		expect(api.p.maker.readMade("mount")).toBe("1");
		expect(api.p.maker.replaceMade("mount")).toBe("done");
		expect(api.p.made).toBe(2);
	});

	it("keeps nothing of a creator removed before the reload", async () => {
		await load();
		await api.slothlet.api.remove("B");
		expect(api.p.made).toBeUndefined();
		await api.slothlet.reload();
		expect(api.p.made).toBeUndefined();
		expect(api.p.peer.replaceMade("mount")).toBe("done");
		expect(api.p.peer.readMade("mount")).toBe("peer");
	});
});
