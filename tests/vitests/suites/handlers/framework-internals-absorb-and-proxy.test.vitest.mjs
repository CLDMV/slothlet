/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/framework-internals-absorb-and-proxy.test.vitest.mjs
 *	@Date: 2026-11-29T23:11:11-08:00 (1796022671)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:41-08:00 (1796023181)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview absorbsFrameworkName for a dispatcher marker on a branded wrapper, and markSlothletProxy for a non-object.
 *
 * @description
 * A definition of a framework-prefixed name is absorbed (nothing stored), except slothlet's own dispatcher markers on a
 * wrapper branded framework-internal: a merged version dispatcher carries those, so they are defined as usual. Recording
 * a Proxy as slothlet's is a no-op for a value that is not an object.
 * @module tests/vitests/suites/handlers/framework-internals-absorb-and-proxy
 */

import { describe, it, expect } from "vitest";
import { absorbsFrameworkName, markFrameworkInternal, markSlothletProxy, isSlothletProxy } from "#handlers/framework-internals";

describe("framework-internals > absorbsFrameworkName with a wrapper", () => {
	const descriptor = { value: true, configurable: true };

	it("lets a dispatcher marker through on a branded wrapper", () => {
		const wrapper = markFrameworkInternal({});
		expect(absorbsFrameworkName({}, "____isVersionDispatcher", descriptor, wrapper)).toBe(undefined);
		expect(absorbsFrameworkName({}, "____logicalPath", descriptor, wrapper)).toBe(undefined);
	});

	it("absorbs the same marker on a wrapper that is not branded", () => {
		expect(absorbsFrameworkName({}, "____isVersionDispatcher", descriptor, {})).toBe(true);
	});

	it("absorbs another framework name even on a branded wrapper", () => {
		const wrapper = markFrameworkInternal({});
		expect(absorbsFrameworkName({}, "____somethingElse", descriptor, wrapper)).toBe(true);
	});
});

describe("framework-internals > markSlothletProxy", () => {
	it("hands back a value that is not an object, recording nothing", () => {
		expect(markSlothletProxy(5)).toBe(5);
		expect(markSlothletProxy(null)).toBe(null);
		expect(isSlothletProxy(5)).toBe(false);
	});
});
