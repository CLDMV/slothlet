/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/delete-accessor-refusal.test.vitest.mjs
 *	@Date: 2026-12-18T06:31:35-08:00 (1797604295)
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
 * @fileoverview A refused delete of a getter or setter leaves the member in place (#1391).
 *
 * @description
 * Fixture `api_test_1391_delete_accessor_refusal`: the base module's `data/obj` exports an object with a data member `x`
 * and a getter and setter pair `sx` over a closure value; `mod/act` deletes a member of an object below `self` and
 * answers the error code. A deny on `data.obj` refuses the delete of `sx` with `PERMISSION_DENIED` for the suffixes the
 * issue names (no suffix, `:call`, `:access`, `:full` — writing the accessor needs the right to call the object that
 * holds it, docs/PERMISSIONS.md "Write Permissions"), and the member must still be there afterwards: a refused write
 * changes nothing (#1391). The delete operator and `Reflect.deleteProperty` go through the same trap, so both are held
 * to it. A `:read` or `:write` deny on the holder does not reach the member's delete, an allowed delete removes the
 * member, and a refused delete of a data member beside it (a deny on its own path) leaves it in place.
 * @module tests/vitests/suites/permissions/delete-accessor-refusal
 */

import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1391_delete_accessor_refusal");

const DENIED = "PERMISSION_DENIED";

/** The deny suffixes on the holder that refuse the delete of the accessor it holds (the issue's four). */
const REFUSING = ["", ":call", ":access", ":full"];

/** The deny suffixes on the holder that do not reach a member's delete, so the delete is allowed. */
const NOT_REACHING = [":read", ":write"];

/** The routes a delete is made by. */
const ROUTES = ["delete", "reflect"];

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The rules: a write grant on the data subtree, and a deny on `data.obj` with the suffix (null for no deny at all).
 * @param {string|null} suffix - The deny's suffix, or null for no deny.
 * @returns {Array<object>} The rules.
 */
const rules = (suffix) => [
	{ caller: "mod.**", target: "data.**:write", effect: "allow" },
	...(suffix === null ? [] : [{ caller: "mod.**", target: `data.obj${suffix}`, effect: "deny" }])
];

/**
 * Delete a member of `data.obj` as the module, by a route.
 * @param {object} api - The api.
 * @param {string} member - The member to delete.
 * @param {string} route - `delete` or `reflect`.
 * @returns {Promise<string>} The error code, "ok", or "refused".
 */
const del = async (api, member, route) => api.mod.act(["data", "obj"], member, route);

describe.each(matrix)("a refused delete of an accessor > $mode / $runtime", ({ mode, runtime }) => {
	/**
	 * Boot the fixture under `rules`, with the caller mounted and every member loaded.
	 * @param {Array<object>} ruleList - The rules.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (ruleList) => {
		const api = await slothlet({
			base: `${FIXTURE}/base`,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: ruleList }
		});
		await api.slothlet.api.add("mod", `${FIXTURE}/mod`, { id: "mod" });
		await api.mod.act;
		await api.data.obj;
		return api;
	};

	it(`a deny on the holder refuses the delete of the accessor and leaves it in place (${ROUTES.join(" / ")})`, async () => {
		const mismatches = [];
		for (const suffix of REFUSING) {
			for (const route of ROUTES) {
				const api = await boot(rules(suffix));
				const code = await del(api, "sx", route);
				if (code !== DENIED) mismatches.push(`${suffix || "(no suffix)"} / ${route}: code ${code}, want ${DENIED}`);
				let obj;
				try {
					obj = await api.data.obj;
					if (!("sx" in obj)) mismatches.push(`${suffix || "(no suffix)"} / ${route}: "sx" is gone after the refused delete`);
					else if (obj.sx !== 1) mismatches.push(`${suffix || "(no suffix)"} / ${route}: sx holds ${obj.sx}, want 1`);
				} catch (error) {
					mismatches.push(`${suffix || "(no suffix)"} / ${route}: reading the node threw ${error?.code ?? error?.message}`);
				}
			}
		}
		expect(mismatches).toEqual([]);
	});

	it("a :read or :write deny on the holder does not reach the member's delete", async () => {
		for (const suffix of NOT_REACHING) {
			for (const route of ROUTES) {
				const api = await boot(rules(suffix));
				const code = await del(api, "sx", route);
				expect(code).toBe("ok");
				const obj = await api.data.obj;
				expect("sx" in obj).toBe(false);
			}
		}
	});

	it("a refused delete of the data member beside it leaves it in place", async () => {
		for (const route of ROUTES) {
			// A deny on the data member's own path is what refuses its delete (a deny on the holder does not reach it).
			const api = await boot([
				{ caller: "mod.**", target: "data.**:write", effect: "allow" },
				{ caller: "mod.**", target: "data.obj.x", effect: "deny" }
			]);
			const code = await del(api, "x", route);
			expect(code).toBe(DENIED);
			const obj = await api.data.obj;
			expect("x" in obj).toBe(true);
			expect(obj.x).toBe(1);
		}
	});

	it("an allowed delete of the accessor removes it", async () => {
		for (const route of ROUTES) {
			const api = await boot(rules(null));
			const code = await del(api, "sx", route);
			expect(code).toBe("ok");
			const obj = await api.data.obj;
			expect("sx" in obj).toBe(false);
		}
	});
});
