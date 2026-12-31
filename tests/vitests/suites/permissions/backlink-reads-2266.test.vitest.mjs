/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/backlink-reads-2266.test.vitest.mjs
 *	@Date: 2026-12-30T15:00:00-08:00 (1798671600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T15:00:00-08:00 (1798671600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A member a back-link leads to is read and printed as the object's own node decides it.
 *
 * @description
 * Fixture `api_test_2266_inspect_backlink`: the host writes an object holding a denied member at `v.r`, and the
 * object refers back to itself — a child holding it (`r.kid = { up: r }`), an array holding it (`r.kids = [r]`), and
 * two levels down (`r.a = [{ b: [{ top: r }] }]`). In plain JavaScript `r.kid.up === r`, so a read through the
 * back-link is a read of the object's own node: `self.v.r.kid.up.secret.s` answers what `self.v.r.secret.s` answers,
 * refused, and `util.inspect` of the node prints the back-link's copy as the node it belongs to, the denied member
 * left out. The walk answered it as a fresh view at the path it was read at instead, where no rule refuses the member
 * — the read went through, and the print showed it — on an object the host wrote, whose plain object keeps no cycle
 * record; a mount the build recorded (an inline add) already answered its back-links as its node.
 *
 * @module tests/vitests/suites/permissions/backlink-reads-2266
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The fixture: the generic reader that walks a dotted path. */
const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_2266_inspect_backlink/api/reader");

/** What a refused read answers with. */
const REFUSED = "SlothletError";

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

describe.each(CONFIGS)("Permissions > a back-link reads as the object's own node > $mode/$runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Boot the instance and have the host write the back-linked object at `v.r`.
	 * @param {boolean} [denied=true] - Whether the deny rule on `v.r.secret` is set.
	 * @param {boolean} [arrays=true] - Whether the object holds the array back-links beside the child. The array
	 *   element's print is its own residual (a member the print reaches through an array element shows even where
	 *   the element's read is refused), so the print row takes the child back-link alone.
	 * @returns {Promise<object>} The api.
	 */
	async function build(denied = true, arrays = true) {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			...(denied
				? { permissions: { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "v.r.secret", effect: "deny" }] } }
				: {})
		});
		const r = { v: 1, secret: { s: "x" } };
		r.kid = { up: r };
		if (arrays) {
			r.kids = [r];
			r.a = [{ b: [{ top: r }] }];
		}
		api.v = {};
		api.v.r = r;
		return api;
	}

	it("the direct read of the denied member is refused (the control)", async () => {
		await build();
		expect(await api.reader.readAt("v.r")).toBe(REFUSED);
	});

	it.each([
		["a child holding the object", "v.r.kid.up"],
		["an array holding the object", "v.r.kids.0"],
		["two levels down", "v.r.a.0.b.0.top"]
	])("%s is refused", async (_label, path) => {
		await build();
		expect(await api.reader.readAt(path)).toBe(REFUSED);
	});

	it("util.inspect prints the back-link's copy as the node it belongs to, the denied member left out", async () => {
		await build(true, false);
		const print = await api.reader.inspectAt("v.r", 3);
		expect(print).not.toContain("secret");
		// The child holding the object is printed as the object's own copy, the node's members gated as they read.
		expect(print).toContain("kid");
	});

	it("without the deny the back-links read as the object does", async () => {
		await build(false);
		expect(await api.reader.readAt("v.r")).toBe("x");
		expect(await api.reader.readAt("v.r.kid.up")).toBe("x");
		expect(await api.reader.readAt("v.r.kids.0")).toBe("x");
		expect(await api.reader.readAt("v.r.a.0.b.0.top")).toBe("x");
	});

	it("the host reads the back-links in full", async () => {
		await build();
		expect(api.v.r.kid.up.secret.s).toBe("x");
		expect(api.v.r.kids[0].secret.s).toBe("x");
	});

	it("a mount the build recorded keeps its back-links refused (the inline add's shapes, #2006)", async () => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "syn.x.secret", effect: "deny" }] }
		});
		const x = { secret: { s: "s" } };
		x.fn = function () {};
		x.fn.owner = x;
		x.a = {};
		x.a.me = x;
		x.a.b = { root: x };
		await api.slothlet.api.add("syn", { exports: { x } }, { id: "syn" });
		expect(await api.reader.readAt("syn.x")).toBe(REFUSED);
		expect(await api.reader.readAt("syn.x.fn.owner")).toBe(REFUSED);
		expect(await api.reader.readAt("syn.x.a.me")).toBe(REFUSED);
		expect(await api.reader.readAt("syn.x.a.b.root")).toBe(REFUSED);
	});
});
