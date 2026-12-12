/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/setter-deny-suffix.test.vitest.mjs
 *	@Date: 2026-12-12T02:20:00-08:00 (1797070800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:20:00-08:00 (1797070800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny rule on a setter's own path decides a write to it as it decides a write to a data member (#1361): a
 * deny with no suffix, `:read`, `:access`, `:write` or `:full` refuses it, and a `:call` deny does not. A deny on the object
 * holding the setter refuses it.
 *
 * @description
 * Fixture `api_test_setter_deny_suffix`: `data.obj` holds a data member `x` and an accessor `sx` over it; `data` (the
 * owning module) and `other` each assign members of it. A rule denies one caller a member with each suffix. Each case runs
 * for the member `x` and for the accessor `sx` with the same rules: the accessor has to answer as the data member does. The
 * module without a write grant, the one with a grant, and the owner are covered; eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/setter-deny-suffix
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_setter_deny_suffix");

const SUFFIXES = ["", ":read", ":write", ":call", ":access", ":full"];
// What each deny does to the write of a member, as the table of levels gives it.
const REFUSES_WRITE = { "": true, ":read": true, ":write": true, ":call": false, ":access": true, ":full": true };
const DENIED = "PERMISSION_DENIED";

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
			expect(got["write.x"]).toBe(REFUSES_WRITE[suffix] ? DENIED : "ok");
			expect(got["write.sx"]).toBe(got["write.x"]);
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

	it("a deny on the object holding the setter refuses the write of both members", async () => {
		const got = await answers([{ caller: "other.**", target: "data.obj", effect: "deny" }], "other");
		expect(got["write.x"]).toBe(DENIED);
		expect(got["write.sx"]).toBe(DENIED);
	});
});
