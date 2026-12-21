/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-root-inline-record.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the record holds after an inline add at the root: the members it brought, and nothing at the name the
 * inline entry is built under internally.
 * @module tests/vitests/suites/ownership/api-root-inline-record.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_force_overwrite_ownership", "base");

let work = null;
let realKeyBase = null;

beforeAll(() => {
	work = makeTestTmpDirSync("root-inline-record");
	realKeyBase = path.join(work, "api");
	mkdirSync(path.join(realKeyBase, "synthetic"), { recursive: true });
	writeFileSync(path.join(realKeyBase, "synthetic", "s.mjs"), 'export function s() {\n\treturn "s";\n}\n');
});

afterAll(() => {
	if (work) rmSync(work, { recursive: true, force: true });
});

/**
 * The paths the record holds an entry for.
 * @param {object} ownership - The ownership manager.
 * @returns {string[]} The paths.
 */
function recordedPaths(ownership) {
	return [...ownership.pathToModule.keys()];
}

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER" || name === "LAZY"))(
	"an inline add at the root ($name)",
	({ config }) => {
		it("records its members and nothing at `synthetic`", async () => {
			const api = await slothlet({ ...config, base: BASE, silent: true });
			try {
				const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
				await api.slothlet.api.add("", { rk3: () => 1, rp3: 1 }, { id: "ir3" });
				expect(api.rk3()).toBe(1);
				expect(api.rp3).toBe(1);
				const recorded = recordedPaths(ownership);
				expect(recorded.filter((at) => at === "synthetic" || at.startsWith("synthetic."))).toEqual([]);
				expect(String(ownership.getCurrentOwner("rk3")?.moduleID).startsWith("ir3")).toBe(true);
				expect(String(ownership.getCurrentOwner("rp3")?.moduleID).startsWith("ir3")).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("leaves the owner of a real key named `synthetic` as it was", async () => {
			const api = await slothlet({ ...config, base: realKeyBase, silent: true });
			try {
				await api.synthetic;
				const ownership = resolveWrapper(api.synthetic).____slothlet.handlers.ownership;
				const owners = (at) => (ownership.getPathHistory(at) ?? []).map((entry) => String(entry.moduleID));
				const before = [owners("synthetic"), owners("synthetic.s")];
				await api.slothlet.api.add("", { rk3: () => 1 }, { id: "ir3" });
				expect([owners("synthetic"), owners("synthetic.s")]).toEqual(before);
				expect(await api.synthetic.s()).toBe("s");
				expect(api.rk3()).toBe(1);
			} finally {
				await api.shutdown();
			}
		});

		it("records nothing at `synthetic` when the inline add's key is `synthetic` holding an object", async () => {
			const api = await slothlet({ ...config, base: BASE, silent: true });
			try {
				const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
				await api.slothlet.api.add("", { synthetic: { a: 1, f: () => 2 } }, { id: "ir4" });
				expect(api.a).toBe(1);
				expect(api.f()).toBe(2);
				const recorded = recordedPaths(ownership);
				expect(recorded.filter((at) => at === "synthetic" || at.startsWith("synthetic."))).toEqual([]);
			} finally {
				await api.shutdown();
			}
		});

		it("leaves the owner of a real key named `synthetic` as it was when the inline add's key is `synthetic`", async () => {
			const api = await slothlet({ ...config, base: realKeyBase, silent: true });
			try {
				await api.synthetic;
				const ownership = resolveWrapper(api.synthetic).____slothlet.handlers.ownership;
				const owners = (at) => (ownership.getPathHistory(at) ?? []).map((entry) => String(entry.moduleID));
				const before = [owners("synthetic"), owners("synthetic.s")];
				await api.slothlet.api.add("", { synthetic: { a: 1 } }, { id: "ir4" });
				expect([owners("synthetic"), owners("synthetic.s")]).toEqual(before);
				expect(await api.synthetic.s()).toBe("s");
			} finally {
				await api.shutdown();
			}
		});
	}
);
