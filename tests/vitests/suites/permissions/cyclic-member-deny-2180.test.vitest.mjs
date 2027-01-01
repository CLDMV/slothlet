/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/cyclic-member-deny-2180.test.vitest.mjs
 *	@Date: 2026-12-31T03:13:54-08:00 (1798715634)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T15:07:47-08:00 (1798758467)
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

const HANDED_BASE = path.resolve("api_tests/api_test_lazy_handed_node_2180/api");
const HANDED_NARROW = [{ caller: "caller.**", target: "things.x.conn.self:read", effect: "deny" }];
const HANDED_BROAD = [{ caller: "caller.**", target: "things.**:read", effect: "deny" }];

const HANDED_CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["precise", "fast"].flatMap((attribution) => [
			{ mode, runtime, attribution, rules: HANDED_NARROW, deny: "narrow" },
			{ mode, runtime, attribution, rules: HANDED_BROAD, deny: "broad" }
		])
	)
);

describe.each(HANDED_CONFIGS)(
	"a node a module hands out before it loads is held to the module that handed it out — $mode / $runtime / $attribution / $deny",
	({ mode, runtime, attribution, rules }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		it("the await of the handed stand-in refuses as the module's read does", async () => {
			api = await slothlet({
				base: HANDED_BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
			});
			let answer;
			try {
				const handed = await api.caller.handNode();
				answer = handed === undefined ? "undefined" : "handed";
			} catch (error) {
				answer = error?.code ?? error?.name ?? "threw";
			}
			expect(answer, `${mode} / ${runtime} / ${attribution}`).toBe("PERMISSION_DENIED");
		});
	}
);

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

describe.each(CONFIGS)("a deny beneath the object holds the reference as a view — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("the read hands the held view and reports its denial once at the gate", async () => {
		// A deny sitting only beneath the object (things.x.conn.** names the object, no path above it) does not
		// refuse the reference's read: it hands the node held to the reader, the view's denied members stripped
		// from every view of it. The read reports its denial once at the gate's ask — the answering routes ask
		// the same verdict with the reporting off. The description redaction's own consults report beside it,
		// so the row pins the read's whole count (3) until those consults change with it.
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "things.x.conn.**:read", effect: "deny" }] }
		});
		const denials = [];
		api.slothlet.lifecycle.on("permission:denied", (payload) => denials.push(payload));
		const answer = await api.reader.one.probeRef();
		expect(answer).toBe("handed");
		expect(denials).toHaveLength(3);
	});

	it("a deny aimed at another caller decides nothing about the reference's shape", async () => {
		// An exact deny on the member for a caller the reader is not (admin.**) must not flip the reader's strip
		// verdict into a refusal: the shape is the posture the reading caller's own rules give it. The reader's own
		// subtree deny strips, so the read hands the held view.
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "admin.**", target: "things.x.conn.self:read", effect: "deny" },
					{ caller: "reader.**", target: "things.x.conn.**:read", effect: "deny" }
				]
			}
		});
		const answer = await api.reader.one.probeRef();
		expect(answer).toBe("handed");
	});
});
