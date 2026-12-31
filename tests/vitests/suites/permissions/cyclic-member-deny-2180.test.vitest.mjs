/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/cyclic-member-deny-2180.test.vitest.mjs
 *	@Date: 2026-12-31T03:13:54-08:00 (1798715634)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T03:49:32-08:00 (1798717772)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_cyclic_member_deny_2180/base");

const NARROW = [{ caller: "reader.**", target: "things.x.conn.self:read", effect: "deny" }];
const BROAD = [{ caller: "reader.**", target: "things.**:read", effect: "deny" }];

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a read deny on a cyclic member holds the read and its description — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set and run the reader module's probe.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<object>} What the reader saw: the listing, the read's answer, the descriptor's answer.
	 */
	async function run(rules) {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		return api.reader.one.probe();
	}

	it("a narrow deny on things.x.conn.self:read", async () => {
		const seen = await run(NARROW);
		// The listing leaves the member out; the read of it and the description of it are refused as the read is.
		// The keys keep the object's own order (`conn` holds open, count, self): a listing never reorders.
		expect(seen.keys).toEqual(["open", "count"]);
		expect(seen.read).toBe("PERMISSION_DENIED");
		// The description is refused as the read is: the member is absent from it, as the listing leaves it out — a
		// descriptor trap cannot throw without breaking the listings that consult descriptions.
		expect(seen.desc).toBe("absent");
		// A member of the object's the deny does not name reads as it would with no cyclic member there.
		expect(seen.plain).toBe("handed:7");
	});

	it("a broad deny on things.**:read", async () => {
		const seen = await run(BROAD);
		// The cyclic member is left out as the read of it is denied; `count` is left out with it, as any member the
		// reader may not read is (a broad deny denies its read too — the listing withholds a read-denied member,
		// as every listing does).
		expect(seen.keys).toEqual(["open"]);
		expect(seen.read).toBe("PERMISSION_DENIED");
		// The description is refused as the read is: the member is absent from it, as the listing leaves it out — a
		// descriptor trap cannot throw without breaking the listings that consult descriptions.
		expect(seen.desc).toBe("absent");
		expect(seen.plain).toBe("PERMISSION_DENIED");
	});
});
