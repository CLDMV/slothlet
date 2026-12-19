/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-mount-delete.test.vitest.mjs
 *	@Date: 2026-12-19T10:59:28-08:00 (1797706768)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:05:56-08:00 (1797714356)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete of an add mount's key is a removal of the mount (#1717 design §4, seam M, written for M-A;
 * #1719, #1720): the module's owner records and code go, `impl:removed` fires for its paths, and a later add and remove
 * at the same path does not bring the deleted mount back. Seam M is settled as a refusal: deleting a mount's key is
 * refused with an error naming `api.slothlet.api.remove()`, and nothing changes. The rows are `it.fails` until the
 * mount-delete refusal (#1719) lands and rewrites them to expect it. Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_root_placement` (`other/` and `other2/` are two modules for the mount point `other`).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(MATRIX)("deleting an add mount — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load() {
		const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
		if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
		api = await slothlet(config);
		await api.slothlet.api.add("other", path.join(FIXTURE, "other"), { id: "other" });
		return api;
	}

	it.fails("a later add and remove at the path does not bring a deleted mount back (the mount-delete refusal (#1719))", async () => {
		await load();
		delete api.other;
		await api.slothlet.api.add("other", path.join(FIXTURE, "other2"), { id: "other2" });
		expect(api.other.tools.ping()).toBe("pong2");
		await api.slothlet.api.remove("other2");
		expect("other" in api).toBe(false);
	});

	it.fails("fires impl:removed for the mount's paths (the mount-delete refusal (#1719))", async () => {
		await load();
		const removed = [];
		api.slothlet.lifecycle.on("impl:removed", (data) => removed.push(data.path.join(".")));
		delete api.other;
		expect(removed).toEqual(expect.arrayContaining(["other.tools", "other.box"]));
	});

	it.fails("a function of the deleted mount held from before no longer runs (the mount-delete refusal (#1719))", async () => {
		await load();
		const ping = api.other.tools.ping;
		delete api.other;
		expect(() => ping()).toThrow();
	});

	it.fails("a removal after the delete leaves nothing of the module registered (the mount-delete refusal (#1719))", async () => {
		await load();
		delete api.other;
		expect(await api.slothlet.api.remove("other")).toBe(false);
	});
});
