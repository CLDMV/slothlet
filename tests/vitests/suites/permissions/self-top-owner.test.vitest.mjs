/**
 * @fileoverview With `owner: true`, a member a module creates at the top of `self` is owned by it, as one created on a
 * node of its own is (#1483).
 *
 * @description
 * Under a deny-by-default policy with `owner: true`, a module that defines an accessor and assigns an object at the top of
 * `self` reads, writes and deletes them, as it does the same members created on one of its own nodes. An explicit deny on a
 * member still wins in both places. Eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/self-top-owner
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_self_top_owner/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a member created at the top of self is owned by its creator ($mode, $runtime)", (config) => {
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance with the given rules.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (rules = []) => {
		api = await slothlet({ base: BASE, ...config, silent: true, permissions: { mode: "on", policy: "deny", owner: true, rules } });
		await api.actor;
		await api.m.box;
		return api;
	};

	it("answers the same for the top of self as for one of its own nodes", async () => {
		await build();
		for (const place of ["node", "top"]) {
			expect(await api.actor.create(place), place).toEqual({ accessor: "ok", object: "ok" });
		}
		const onNode = await api.actor.use("node");
		expect(onNode).toEqual({ read: 1, write: 1, object: 1, remove: true });
		expect(await api.actor.use("top")).toEqual(onNode);
	});

	it("lets an explicit deny win at the top of self and on the node alike", async () => {
		await build([
			{ caller: "actor.**", target: "acc", effect: "deny" },
			{ caller: "actor.**", target: "m.box.acc", effect: "deny" }
		]);
		for (const place of ["node", "top"]) await api.actor.create(place);
		const onNode = await api.actor.use("node");
		expect(onNode.read).toEqual("PERMISSION_DENIED");
		expect(await api.actor.use("top")).toEqual(onNode);
	});
});
