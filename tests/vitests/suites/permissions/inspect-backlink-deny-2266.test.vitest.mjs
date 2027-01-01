/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/inspect-backlink-deny-2266.test.vitest.mjs
 *	@Date: 2026-12-30T17:37:44-08:00 (1798681064)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:46-08:00 (1798825546)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member the rules deny is left out wherever a back-link leads to it, as the read is refused
 * (#2266).
 *
 * Fixture `api_test_2266_inspect_backlink`: the host plants `v.r` — a value with a denied `secret` and a
 * back-link to itself in one of three shapes (a child holding its parent, a list holding the parent, a value
 * two levels of array and object away) — and the guest module reads `self.v.r.secret.s` directly and through
 * the back-link's copy, and prints both with `util.inspect`. Under a deny on `v.r.secret` for `guest.**`, the
 * direct read and the back-link route's read are refused, and the prints show `secret` nowhere, through the
 * back-link's copy included. A value with no back-link prints clean, and a reader no rule denies reads and
 * prints as plain JavaScript does.
 *
 * @module tests/vitests/suites/permissions/inspect-backlink-deny-2266
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_2266_inspect_backlink/base");

/** The configs the rows run under: eager/lazy, async/live. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The deny the issue's repro runs under. */
const DENY = [{ caller: "guest.**", target: "v.r.secret", effect: "deny" }];

/** The back-link shapes the issue names, with the member steps from `v.r` to the back-link's copy. */
const SHAPES = {
	kid: {
		plant: (r) => {
			r.kid = { up: r };
		},
		route: ["kid", "up"]
	},
	list: {
		plant: (r) => {
			r.sub = { list: [r] };
		},
		route: ["sub", "list", 0]
	},
	deep: {
		plant: (r) => {
			r.a = [{ b: [{ top: r }] }];
		},
		route: ["a", 0, "b", 0, "top"]
	}
};

describe.each(CONFIGS)("a denied member stays out of the print through a back-link — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<void>}
	 */
	async function load(rules) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
	}

	/**
	 * Plant the value with one back-link shape and report the guest's rows.
	 * @param {keyof typeof SHAPES} shape - The back-link shape.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<{direct: string, routeRead: string, print: string, routePrint: string}>} The guest's rows.
	 */
	async function rowsFor(shape, rules) {
		await load(rules);
		const r = { v: 1, secret: { s: "x" } };
		SHAPES[shape].plant(r);
		api.v = {};
		api.v.r = r;
		return api.guest.rows(SHAPES[shape].route);
	}

	it.each(Object.keys(SHAPES))("the print and the reads leave secret out through the %s back-link", async (shape) => {
		const rows = await rowsFor(shape, DENY);
		expect(rows.direct, "the direct read is refused").toBe("throw: PERMISSION_DENIED");
		expect(rows.routeRead, `the read through the ${shape} back-link is refused`).toBe("throw: PERMISSION_DENIED");
		// The denied member's content, not only its key: a print that shows the value it holds leaks all the same.
		expect(rows.print, "the print leaves the denied member's key out").not.toContain("secret");
		expect(rows.print, "the print leaves the denied member's content out").not.toContain("s: 'x'");
		expect(rows.routePrint, `the ${shape} back-link's copy prints no secret key`).not.toContain("secret");
		expect(rows.routePrint, `the ${shape} back-link's copy prints no secret content`).not.toContain("s: 'x'");
	});

	it("the print of a value with no back-link shows no secret either (control)", async () => {
		await load(DENY);
		api.v = {};
		api.v.r = { v: 1, secret: { s: "x" } };
		const rows = await api.guest.rows(["v"]);
		expect(rows.direct, "the direct read is refused").toBe("throw: PERMISSION_DENIED");
		expect(rows.print, "the print shows no secret").not.toContain("secret");
	});

	it("a reader no rule denies reads and prints the value as it is, through an array too (control)", async () => {
		const kid = await rowsFor("kid", []);
		expect(kid.direct, "the direct read answers the value").toBe("x");
		expect(kid.routeRead, "the back-link route's read answers the value").toBe("x");
		expect(kid.print, "the print shows secret").toContain("secret");
		const list = await rowsFor("list", []);
		expect(list.print, "the array's elements print for a reader allowed to read them").toContain("secret");
	});
});
