/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/root-assign-inspect-cycle.test.vitest.mjs
 *	@Date: 2026-12-18T12:20:00+00:00 (1797596400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T11:39:08-08:00 (1797881948)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-referring object assigned at the api root inspects like plain JS (#1420).
 *
 * `util.inspect(api.r)` on `{ a: 1, kids: [{ i, up: o }, ...] }` must print `[Circular *1]` where
 * `up` leads back to `r`, at a bounded depth and at `depth: null`, instead of re-expanding a fresh
 * member view at every step, and a root self-cycle — `s.self = s` on the object itself — must print
 * `<ref *1> { v: 1, self: [Circular *1] }` as the plain value does, not the node expanded a second
 * time. Every row asserts the exact text a twin built by the same factory prints, the way
 * api-manager/inspect-hook-circular does. The same shape exported from a module file already prints
 * correctly; the suite pins that as the control.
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

		function buildSelfCycle() {
			const s = { v: 1 };
			s.self = s;
			return s;
		}

		it("prints as the plain twin does where up leads back (depth 10)", async () => {
			api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
			api.r = buildRootObject();
			expect(util.inspect(api.r, { depth: 10 })).toBe(util.inspect(buildRootObject(), { depth: 10 }));
		});

		it("prints as the plain twin does where up leads back (depth null)", async () => {
			api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
			api.r = buildRootObject();
			expect(util.inspect(api.r, { depth: null })).toBe(util.inspect(buildRootObject(), { depth: null }));
		});

		it("a root self-cycle prints as the plain twin does at depth null", async () => {
			api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
			api.s = buildSelfCycle();
			expect(util.inspect(api.s, { depth: null })).toBe(util.inspect(buildSelfCycle(), { depth: null }));
		});

		it("the same shape exported from a module file prints as the plain twin does (control)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			expect(util.inspect(api.data.o, { depth: 10 })).toBe(util.inspect(buildRootObject(), { depth: 10 }));
		});
	}
);
