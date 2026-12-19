/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-load-failure.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:35:14-08:00 (1796985314)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A pre-load call whose node's load fails: the forwarding's rejection fires before the body's own
 * caller capture, and the view's crossing runs under the caller the call's entry resolved (#1254, review S2). The
 * fixture is written by the suite (a module that throws while it loads), since a broken module cannot sit beside
 * the shared fixture's healthy ones.
 * @module tests/vitests/suites/lazy/lazy-load-failure
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "lazy-load-failure-base");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "a"), { recursive: true });
	mkdirSync(path.join(BASE, "b"), { recursive: true });
	writeFileSync(
		path.join(BASE, "a", "use.mjs"),
		[
			"/**",
			" *",
			" *\t@Project: @cldmv/slothlet",
			" *\t@Filename: api_tests/lazy-load-failure-base/a/use.mjs",
			" *\t@Date: 2026-12-11T00:00:00-08:00 (1765440000)",
			" *\t@Author: Nate Corcoran <CLDMV>",
			" *\t@Email: <Shinrai@users.noreply.github.com>",
			" *\t-----",
			" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
			" *\t@Last modified time: 2026-12-11T00:00:00-08:00 (1765440000)",
			" *\t-----",
			" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
			" *",
			" */",
			"",
			"/**",
			" * @fileoverview The only module: awaits `b`'s leaves through this module's view of `self`.",
			" * @module a/use",
			" */",
			"",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"/**",
			" * Await a `b` leaf, as the view rows do.",
			" * @param {string} leaf - Which `b` leaf.",
			" * @returns {Promise<*>} What it answered.",
			" * @public",
			" */",
			"export async function give(leaf) {",
			"\treturn await self.b.give[leaf]();",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "b", "broken.mjs"),
		[
			"/**",
			" *",
			" *\t@Project: @cldmv/slothlet",
			" *\t@Filename: api_tests/lazy-load-failure-base/b/broken.mjs",
			" *\t@Date: 2026-12-11T00:00:00-08:00 (1765440000)",
			" *\t@Author: Nate Corcoran <CLDMV>",
			" *\t@Email: <Shinrai@users.noreply.github.com>",
			" *\t-----",
			" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
			" *\t@Last modified time: 2026-12-11T00:00:00-08:00 (1765440000)",
			" *\t-----",
			" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
			" *",
			" */",
			"",
			"/**",
			" * @fileoverview Throws while it loads, so a call queued on it rejects before any body runs.",
			" * @module b/broken",
			" */",
			"",
			'throw new Error("b.broken: load failed");',
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
});

const RULES = [
	{ caller: "a.**", target: "b.**", effect: "allow" },
	{ caller: "**", target: "c.**", effect: "allow" }
];

const api = () =>
	slothlet({
		base: BASE,
		mode: "lazy",
		runtime: "live",
		silent: true,
		hook: { enabled: false },
		permissions: { policy: "deny", caller: { attribution: "fast", provenance: true }, rules: RULES }
	});

describe("a pre-load call whose load fails (#1254)", () => {
	it("R2-4: the module's await rejects with the load failure, crossed under the entry caller", async () => {
		const instance = await api();
		let caught = null;
		try {
			await instance.a.use.give("broken");
		} catch (error) {
			caught = { name: error?.name, message: error?.message, code: error?.code };
		}
		await instance.shutdown();
		// Pinned from next 3ed07d6ae (2026-12-11): the rejection reaches the module as the load failure — a
		// MODULE_IMPORT_FAILED SlothletError carrying the module's own error — crossed under the entry caller's
		// view, never with no caller.
		expect(caught, `caught=${JSON.stringify(caught)}`).toEqual({
			name: "SlothletError",
			message: caught?.message,
			code: "MODULE_IMPORT_FAILED"
		});
		expect(caught?.message, `caught=${JSON.stringify(caught)}`).toContain("b.broken: load failed");
	});
});
