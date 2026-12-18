/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/root-assign-inspect-cycle.test.vitest.mjs
 *	@Date: 2026-12-18T12:20:00+00:00 (1797596400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T12:49:35+00:00 (1797598175)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-referring object assigned at the api root inspects like plain JS (#1420).
 *
 * `util.inspect(api.r)` on `{ a: 1, kids: [{ i, up: o }, ...] }` must print `[Circular *1]` where
 * `up` leads back to `r`, at a bounded depth and at `depth: null`, instead of re-expanding a fresh
 * member view at every step. The same shape exported from a module file already prints correctly;
 * the suite pins that as the control.
 * @module tests/vitests/suites/unified-wrapper/root-assign-inspect-cycle
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_1420_root_inspect");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)(
	"util.inspect of a self-referring object assigned at the api root (#1420) — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		function buildRootObject() {
			const o = { a: 1, kids: [] };
			for (let i = 0; i < 4; i++) o.kids.push({ i, up: o });
			return o;
		}

		it("prints [Circular *1] where up leads back (depth 10)", async () => {
			api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
			api.r = buildRootObject();
			const text = util.inspect(api.r, { depth: 10 });
			expect(text).toContain("[Circular *1]");
		});

		it("finishes at depth null and prints [Circular *1]", async () => {
			api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
			const s = { v: 1 };
			s.self = s;
			api.s = s;
			const text = util.inspect(api.s, { depth: null });
			expect(text).toContain("[Circular *1]");
		});

		it("the same shape exported from a module file already prints [Circular *1] (control)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			const text = util.inspect(api.data.o, { depth: 10 });
			expect(text).toContain("[Circular *1]");
		});
	}
);
