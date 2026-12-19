/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/owner-accessor-writes.test.vitest.mjs
 *	@Date: 2026-12-13T12:52:27-08:00 (1797195147)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T13:04:08-08:00 (1797195848)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner grant covers a module's own accessor exactly as it covers its own data member.
 *
 * @description
 * Under `policy: "deny"` with `owner: true`, a module's writes beneath its own subtree are granted by the owner
 * grant — which resolves each path's owner in the ownership registry. The registry records a member the walk reads,
 * and registration never reads a getter (running one would run user code at load), so an accessor's path was
 * registered nowhere and the grant refused the module's own setter while granting the data member beside it. The
 * rows hold the grant to the holding subtree: the owner writes its own accessor (`sx`, own on the shallow object
 * and inherited through a 50-level class chain on `deep`) and its own data member in every flow, another module is
 * still refused both, and the values the writes made hold. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/owner-accessor-writes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_owner_accessor_writes");
const OK = "ok";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

/** What each of the module's own writes answers once the grant covers its accessors, and the read back. */
const OWN_OK = { shallowSx: OK, shallowStore: OK, deepSx: OK, deepStore: OK };

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("the owner grant covers a module's own accessor > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture under `policy: "deny"` with `owner: true`, mount the owner module and the guest, and load
	 * their nodes.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async () => {
		api = await slothlet({
			base: `${FIXTURE}/none`,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "deny",
				owner: true,
				rules: [
					{ caller: "m.**", target: "slothlet.**", effect: "allow" },
					{ caller: "g.**", target: "slothlet.**", effect: "allow" }
				]
			}
		});
		await api.slothlet.api.add("m", `${FIXTURE}/mod`);
		await api.slothlet.api.add("g", `${FIXTURE}/guest`);
		await api.m.objs;
		await api.m.w;
		await api.g.detail;
		return api;
	};

	/**
	 * Run the writer in one flow: directly, in a full run the host opens, or in a partial run the host opens.
	 * @param {object} who - The module whose writer runs.
	 * @param {string} flow - `none`, `"full"` or `"partial"`.
	 * @param {string} [leaf] - The writer's function to run.
	 * @returns {Promise<*>} What the writer answered.
	 */
	const flow = (who, flowName, leaf = "detail") => {
		if (flowName === "none") return who[leaf]();
		return api.slothlet.context.scope({
			context: {},
			isolation: flowName === "full" ? "full" : "partial",
			fn: () => who[leaf]()
		});
	};

	it.each(["none", "full", "partial"])("the module's own accessor and data member write in a %s flow", async (flowName) => {
		await boot();
		expect(await flow(api.m.w, flowName)).toEqual(OWN_OK);
		// Under full isolation a module's tree writes land in the run's own copy and never in the instance, so only
		// the none and partial flows leave the values on the instance.
		const kept = flowName === "full" ? 1 : 9;
		expect(api.m.objs.shallow.store).toBe(kept);
		expect(api.m.objs.deep.store).toBe(kept);
		expect(api.m.objs.shallow.sx).toBe(kept);
		expect(api.m.objs.deep.sx).toBe(kept);
	});

	/**
	 * Write `sx` on each object and read its `store` back with no direct write to `store`: only the setter can have written it.
	 * @param {string} flowName - `none`, `full`, `partial` or `self` (a run the module opens itself).
	 * @returns {Promise<{shallow: *, deep: *}>} What each `store` holds.
	 */
	const viaSetter = (flowName) => (flowName === "self" ? api.m.w.viaSetterInRun() : flow(api.m.w, flowName, "viaSetter"));

	// The setter writes `this.store`, so plain JavaScript reads 9 after `sx = 9` on both objects.
	it.each(["none", "full", "partial", "self"])(
		"the data member an own accessor's setter wrote reads back in a %s flow",
		async (flowName) => {
			await boot();
			expect((await viaSetter(flowName)).shallow).toBe(9);
		}
	);

	it.each(["none", "partial"])("the data member an inherited accessor's setter wrote reads back in a %s flow", async (flowName) => {
		await boot();
		expect((await viaSetter(flowName)).deep).toBe(9);
	});

	// #1445: in a full run, or run.self, a class instance's inherited setter does not run. The write gives the run's copy an own
	// data property, `store` stays 1, and plain JavaScript reads 9.
	it.fails.each(["full", "self"])(
		"the data member an inherited accessor's setter wrote reads back in a %s flow (#1445)",
		async (flowName) => {
			await boot();
			expect((await viaSetter(flowName)).deep).toBe(9);
		}
	);

	it("a control: the module reads its own accessor and data member", async () => {
		await boot();
		expect(await api.m.w.readOwn()).toEqual({ shallowSx: 1, shallowStore: 1, deepSx: 1, deepStore: 1 });
	});

	it("a control: another module is refused both, and nothing of the owner's changed", async () => {
		await boot();
		// Another module owns none of the holder: the ownership gate refuses it before any rule is asked.
		expect(await api.g.detail()).toEqual({
			shallowSx: NOT_OWNED,
			shallowStore: NOT_OWNED,
			deepSx: NOT_OWNED,
			deepStore: NOT_OWNED
		});
		expect(api.m.objs.shallow.store).toBe(1);
		expect(api.m.objs.deep.store).toBe(1);
	});
});
