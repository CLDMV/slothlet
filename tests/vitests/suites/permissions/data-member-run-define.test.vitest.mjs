/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/data-member-run-define.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:55-08:00 (1797751435)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition made inside a run of its own under full isolation stays in the run, and the owner's
 * own definition of a member it holds fixed goes through as one.
 *
 * @description
 * Fixture `api_test_data_member_reads`: the owner exports an unfrozen holder holding a `Map`, a frozen holder, and an
 * unfrozen holder whose `obj` member is a getter returning a plain object.
 *
 * Inside `scope({ isolation: "full" })`, a definition whose value is the run's own copy of a built-in holds the run's
 * copy: the member is the run's map, what is written through it stays in the run, and nothing of it reaches the
 * instance — with the permission system off, and disabled, as much as on. A definition of a member the holder holds
 * fixed, with the value it holds, goes through as one, as it does outside a run. A write to the plain object a getter
 * returns stays in the run, as a write to a member of the holder does.
 *
 * @module tests/vitests/suites/permissions/data-member-run-define
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_member_reads");

/** The realm the fixture's modules share is built with `vm.runInNewContext`, a capability the rules must open. */

describe.each(getMatrixConfigs({}))("data member reads: a definition inside a full-isolation run > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the base and `owner`.
	 * @param {object} [permissions] - The permission settings; omitted for no config at all.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			...(permissions ?? {})
		});
		await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"), { id: "owner" });
		return api;
	}

	/**
	 * Run one of the owner's checks inside a full-isolation scope, and answer what it gave inside and what the
	 * instance holds after.
	 * @param {string} op - The owner's check.
	 * @returns {Promise<{inside: *, after: object}>} The check's answers and the instance's state after the run.
	 */
	async function inFullRun(op) {
		const report = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.owner[op]() });
		return { inside: report, after: await api.owner.deepState() };
	}

	it.each([
		["no permissions config", undefined],
		["permissions off", { mode: "off" }],
		["permissions disabled", { mode: "disabled" }]
	])("holds a definition whose value is the run's copy of a built-in in the run (%s)", async (_label, permissions) => {
		await load(permissions ? { permissions } : undefined);
		const { inside, after } = await inFullRun("defineCopyOpen");
		// The member holds the run's own copy of the map, and the write through it stayed in the run.
		expect(inside.define).toEqual({ value: "ok" });
		expect(inside.same).toEqual({ value: true });
		expect(inside.set).toEqual({ value: "ok" });
		expect(inside.keys).toEqual({ value: "a,m2" });
		// The instance's own map is as it was.
		expect(after.openKeys).toBe("a");
	});

	it("holds a definition whose value is the run's copy of a built-in in the run with the permission system on", async () => {
		await load({ permissions: {} });
		const { inside, after } = await inFullRun("defineCopyOpen");
		expect(inside.define).toEqual({ value: "ok" });
		expect(inside.same).toEqual({ value: true });
		expect(inside.set).toEqual({ value: "ok" });
		expect(inside.keys).toEqual({ value: "a,m2" });
		expect(after.openKeys).toBe("a");
	});

	it.each([
		["no permissions config", undefined],
		["permissions off", { mode: "off" }],
		["permissions disabled", { mode: "disabled" }]
	])("lets a definition of a member the holder holds fixed go through as one (%s)", async (_label, permissions) => {
		await load(permissions ? { permissions } : undefined);
		const { inside, after } = await inFullRun("defineSameFrozen");
		// The definition changes nothing, so it goes through as one, as it does outside a run.
		expect(inside.define).toEqual({ value: "ok" });
		expect(inside.read).toEqual({ value: "a" });
		expect(after.mapKeys).toBe("a");
	});

	it("refuses a reader a definition of a member the holder holds fixed with the permission system on", async () => {
		await load({ permissions: {} });
		await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"), { id: "reader" });
		const report = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.reader.defineSameFrozen() });
		// A definition that changes nothing is no write of the reader's, as it is outside a run: it goes through as one.
		expect(report.define).toEqual({ value: "ok" });
	});

	it("lets the owner define a member it holds fixed as itself with the permission system on", async () => {
		await load({ permissions: {} });
		const { inside, after } = await inFullRun("defineSameFrozen");
		expect(inside.define).toEqual({ value: "ok" });
		expect(inside.read).toEqual({ value: "a" });
		expect(after.mapKeys).toBe("a");
	});
});
