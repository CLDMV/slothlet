/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/setter-deny-suffix.test.vitest.mjs
 *	@Date: 2026-12-11T21:47:44-08:00 (1797054464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T14:17:20-08:00 (1797200240)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny rule on a setter's own path decides a write to it as it decides a write to a data member (#1361).
 *
 * @description
 * Fixture `api_test_setter_deny_suffix`: `data.obj` holds a data member `x` and an accessor `sx` over it; `data` (the
 * owning module) and `other` each assign members of it. A rule denies one caller a member with each suffix. Each case runs
 * for the member `x` and for the accessor `sx` with the same rules, and the accessor has to answer as the data member does.
 * The module without a write grant, the one with a grant, and the owner are covered; eager and lazy; async and live.
 *
 * What a module without a write grant gets is decided by `docs/PERMISSIONS.md`, "Write Permissions": only a `:write` or
 * `:full` suffix makes a rule a write rule, and "A denying write rule refuses the write with `PERMISSION_DENIED`, whatever
 * the module owns"; "With no matching write rule, ownership decides (`LOOSE_SET_NOT_OWNED`)". So a deny with no suffix,
 * `:read`, `:access` or `:call` leaves ownership to refuse it, and `:write` or `:full` refuses it by the rule.
 * @module tests/vitests/suites/permissions/setter-deny-suffix
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_setter_deny_suffix");

const SUFFIXES = ["", ":read", ":write", ":call", ":access", ":full"];
// What each deny does to the write of a member, as the table of levels gives it.
const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";
// For a module without a write grant: a deny that is a write rule (`:write`, `:full`) refuses by the rule, any other leaves
// the write to ownership.
const WITHOUT_GRANT = { "": NOT_OWNED, ":read": NOT_OWNED, ":write": DENIED, ":call": NOT_OWNED, ":access": NOT_OWNED, ":full": DENIED };

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("a deny rule on a setter's path > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with `rules`, and answer what `caller` gets for each member.
	 * @param {Array<object>} rules - The rules.
	 * @param {string} caller - `data` or `other`.
	 * @returns {Promise<Record<string, string>>} `write.x` and `write.sx`.
	 */
	const answers = async (rules, caller) => {
		api = await slothlet({ base: FIXTURE + "/none", mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.slothlet.api.add("data", FIXTURE + "/data", { id: "data" });
		await api.slothlet.api.add("other", FIXTURE + "/other", { id: "other" });
		await api.data.obj.x;
		const out = {};
		for (const member of ["x", "sx"]) {
			out[`write.${member}`] = await api[caller].act.write(member);
		}
		await api.shutdown();
		api = null;
		return out;
	};

	describe.each(SUFFIXES)("deny %j on the member", (suffix) => {
		const denyBoth = (caller) =>
			["x", "sx"].map((member) => ({ caller: `${caller}.**`, target: `data.obj.${member}${suffix}`, effect: "deny" }));

		it("another module without a write grant: the write of the setter is decided as the data member's is", async () => {
			const got = await answers(denyBoth("other"), "other");
			expect(got["write.x"]).toBe(WITHOUT_GRANT[suffix]);
			expect(got["write.sx"]).toBe(WITHOUT_GRANT[suffix]);
		});

		it("another module with a write grant: the write of the setter is decided as the data member's is", async () => {
			const rules = [{ caller: "other.**", target: "data.obj.**:write", effect: "allow" }, ...denyBoth("other")];
			const got = await answers(rules, "other");
			expect(got["write.sx"]).toBe(got["write.x"]);
		});

		it("the owning module: the write of the setter is decided as the data member's is", async () => {
			const got = await answers(denyBoth("data"), "data");
			expect(got["write.sx"]).toBe(got["write.x"]);
		});
	});

	// `:write` and `:full` on the object are left out: they do not reach a member below it, for the data member either.
	it.each(SUFFIXES.filter((suffix) => suffix !== ":write" && suffix !== ":full"))(
		"a deny %j on the object holding the setter decides the write of both members alike",
		async (suffix) => {
			const got = await answers([{ caller: "other.**", target: `data.obj${suffix}`, effect: "deny" }], "other");
			expect(got["write.x"]).toBe(WITHOUT_GRANT[suffix]);
			expect(got["write.sx"]).toBe(WITHOUT_GRANT[suffix]);
		}
	);
});
