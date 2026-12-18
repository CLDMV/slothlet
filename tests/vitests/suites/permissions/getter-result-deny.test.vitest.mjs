/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-result-deny.test.vitest.mjs
 *	@Date: 2026-12-18T01:00:42-08:00 (1797584442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:11:07-08:00 (1797585067)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny rule on a getter's path protects the object the getter returns, as the same rule protects
 * the same object stored as a data member.
 *
 * @description
 * Fixture `api_test_getter_result_deny`: `ns` exports a getter `n` answering an object holding a data member `s`
 * and a function `fn`, beside the same object stored as the data member `d`; `user` reads, calls and writes through
 * both under `self`, reporting what each answered.
 *
 * A deny rule on the data member's path protects the object stored there, because that object is a node at the
 * member's path: reads into it are refused (a call of a function it holds is a call of the function's own path,
 * which the member's own rule does not reach, and a write to the member is refused as not owned). A getter's result
 * never becomes one, so the same rule on the getter's path protects nothing: a module the rules deny the getter
 * still reads and calls into the object it returns, and a rule naming only what is below the getter is ignored for
 * reads and calls the same way (writes under it are already refused). Expected: a rule on a getter's own path
 * protects what the getter returns, for reads, calls and writes, as it does for the same object stored as data —
 * the read of the getter itself answered the way a plain-data result is — while the host keeps getting the object
 * itself.
 *
 * @module tests/vitests/suites/permissions/getter-result-deny
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_result_deny");

/** The refusal a denied read, call or write is answered with. */
const DENIED = { error: "PERMISSION_DENIED" };

/** What an allowed module reads and calls through the object the getter returns, and through the data member. */
const ALLOWED = { s: { value: "value" }, fn: { value: 1 } };

/** Denies `user` everything on one member's path. */
const denyTarget = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] });

describe.each(getMatrixConfigs({}))("getter result deny: a rule on the getter's path > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base, `ns` and `user`.
	 * @param {object} [permissions={}] - The permission settings.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = {}) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions
		});
		await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
		return api;
	}

	it("with no rules, the module reads and calls through the getter's result and the data member alike", async () => {
		await load();
		expect(await api.user.readS()).toEqual(ALLOWED.s);
		expect(await api.user.callFn()).toEqual(ALLOWED.fn);
		expect(await api.user.readDataS()).toEqual(ALLOWED.s);
		expect(await api.user.callDataFn()).toEqual(ALLOWED.fn);
	});

	it("a deny on the data member's path protects the object stored there for reads (the data baseline)", async () => {
		await load(denyTarget("ns.d"));
		expect(await api.user.readDataS()).toEqual(DENIED);
		// A call of the function the data object holds is a call of the function's own path, which the member's
		// own rule does not reach: it answers as it does with no rule at all.
		expect(await api.user.callDataFn()).toEqual(ALLOWED.fn);
		// A write to the data member is refused as not owned, as a module's write to another module's member is.
		expect(await api.user.writeDataS()).toEqual({ error: "LOOSE_SET_NOT_OWNED" });
	});

	it("a deny on the getter's path protects what the getter returns for reads and calls", async () => {
		await load(denyTarget("ns.n"));
		expect(await api.user.readS()).toEqual(DENIED);
		expect(await api.user.callFn()).toEqual(DENIED);
	});

	it("a deny on the getter's path refuses the module the read of the getter itself", async () => {
		await load(denyTarget("ns.n"));
		expect(await api.user.readGetter()).toEqual(DENIED);
	});

	it("a rule naming only what is below the getter protects reads and calls into the result", async () => {
		await load(denyTarget("ns.n.**"));
		expect(await api.user.readS()).toEqual(DENIED);
		expect(await api.user.callFn()).toEqual(DENIED);
	});

	it("a deny on the getter's path refuses a write under the result, as the data member's rule refuses one", async () => {
		await load(denyTarget("ns.n"));
		expect(await api.user.writeS()).toEqual(DENIED);
	});

	it("the host keeps getting the object itself while the module is denied", async () => {
		await load(denyTarget("ns.n"));
		expect(api.ns.n.s).toBe("value");
		expect(api.ns.n.fn()).toBe(1);
		expect(await api.user.readS()).toEqual(DENIED);
	});

	it("a full run denies the module the getter's result the same as the live caller", async () => {
		await load(denyTarget("ns.n"));
		await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				expect(await api.user.readS()).toEqual(DENIED);
				expect(await api.user.callFn()).toEqual(DENIED);
			}
		});
	});
});
