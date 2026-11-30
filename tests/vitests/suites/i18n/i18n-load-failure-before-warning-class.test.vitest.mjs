/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/i18n/i18n-load-failure-before-warning-class.test.vitest.mjs
 *	@Date: 2026-11-29T23:23:52-08:00 (1796023432)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:35:17-08:00 (1796024117)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A locale that fails to load as the i18n module initialises, before slothlet's warning class exists.
 *
 * @description
 * The i18n module picks the locale from the environment as it loads. When that locale cannot be loaded and nothing has
 * registered slothlet's warning class yet, the failure is held, then raised as a `WARNING_LANGUAGE_LOAD_FAILED`
 * SlothletWarning once the errors module registers the class, so it is not lost. The case loads a fresh module graph with
 * the i18n module first.
 * @module tests/vitests/suites/i18n/i18n-load-failure-before-warning-class
 */

import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => {
	vi.restoreAllMocks();
	vi.resetModules();
});

describe("i18n > a load failure from the import-time initialisation", () => {
	it("is held until the warning class registers, then raised once", async () => {
		const saved = { LANG: process.env.LANG, LANGUAGE: process.env.LANGUAGE, LC_ALL: process.env.LC_ALL };
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		process.env.LANG = "zz_ZZ.UTF-8";
		try {
			vi.resetModules();
			await import("#i18n");
			const failuresBefore = warn.mock.calls.filter((call) => String(call[0]).includes("WARNING_LANGUAGE_LOAD_FAILED"));
			expect(failuresBefore).toHaveLength(0);
			await import("#errors");
			const failures = warn.mock.calls.filter((call) => String(call[0]).includes("WARNING_LANGUAGE_LOAD_FAILED"));
			expect(failures).toHaveLength(1);
		} finally {
			for (const [key, value] of Object.entries(saved)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		}
	});
});
