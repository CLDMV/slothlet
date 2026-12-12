/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/query-tag-from.test.vitest.mjs
 *	@Date: 2026-11-29T23:10:18-08:00 (1796022618)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:47-08:00 (1796023187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview fromQueryTag for no tag and for a tag that is not well formed.
 * @module tests/vitests/suites/helpers/query-tag-from
 */

import { describe, it, expect } from "vitest";
import { fromQueryTag, queryTag } from "#helpers/query-tag";

describe("helpers > fromQueryTag", () => {
	it("answers null for no tag", () => {
		expect(fromQueryTag(null)).toBe(null);
		expect(fromQueryTag(undefined)).toBe(null);
	});

	it("names the value a tag was made from", () => {
		expect(fromQueryTag(queryTag("@scope/pkg"))).toBe("@scope/pkg");
	});

	it("names a tag that is not well formed by its spelling", () => {
		expect(fromQueryTag("%E0%A4%A")).toBe("%E0%A4%A");
		expect(fromQueryTag("100%")).toBe("100%");
	});
});
