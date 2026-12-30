/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/metadata/metadata-key-validation-coverage.test.vitest.mjs
 *	@Date: 2026-05-12T19:35:50-07:00 (1778639750)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:48-08:00 (1798581108)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Coverage for prototype-pollution guards in metadata.mjs:
 *   - #assertSafeMetadataKeySegment early return for non-string / empty-string keys
 *   - #assertSafeMetadataKeySegment throw for dot-notation segments matching
 *     `__proto__` / `prototype` / `constructor`
 *   - #assertNoReservedMetadataKeys recursive `walk()` ternary true arm
 *     (nested-object path, depth ≥ 2)
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TEST_DIRS, materialize, withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";
import slothlet from "../../../../index.mjs";

describe("metadata.mjs key-validation coverage", () => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST });
		await materialize(api, "rootMath.add", 1, 2);
	});

	afterAll(async () => {
		await shutdownTestApi(api);
	});

	it("set silently accepts an empty-string key (length-zero early return)", () => {
		// metadata.set hits setUserMetadata → #mergeMetadataValue → #assertSafeMetadataKeySegment("")
		// where typeof "" === "string" && "".length === 0 → early return, no throw.
		// (metadata.global does pre-validation in api_builder.mjs and would throw before reaching this branch.)
		expect(() => api.slothlet.metadata.set(api.rootMath.add, "", "ignored")).not.toThrow();
	});

	it("set throws METADATA_KEY_INVALID when a dot-segment is __proto__", () => {
		withSuppressedSlothletErrorOutputSync(() => {
			expect(() => {
				api.slothlet.metadata.set(api.rootMath.add, "outer.__proto__.inner", "anything");
			}).toThrow(/METADATA_KEY_INVALID/);
		});
	});

	it("set throws METADATA_KEY_INVALID for a deeply-nested object containing __proto__ (walk depth ≥ 2)", () => {
		// First do a deep but clean set so the assertNoReservedMetadataKeys walk
		// recurses past depth 1 — this hits the line-177 ternary's `path ? ... : key`
		// true arm during the inner walk call.
		expect(() => {
			api.slothlet.metadata.set(api.rootMath.add, "deepClean", { a: { b: { c: 1 } } });
		}).not.toThrow();

		// Then trigger the actual throw with a __proto__ buried two levels deep
		// so the walk has to recurse before noticing the violation. Built via
		// JSON.parse — object-literal syntax treats `__proto__` as a Proto
		// setter rather than an own property, so JSON.parse is the only way to
		// produce an own `__proto__` key from source.
		const tainted = JSON.parse('{"a":{"b":{"__proto__":"tainted"}}}');
		withSuppressedSlothletErrorOutputSync(() => {
			expect(() => {
				api.slothlet.metadata.set(api.rootMath.add, "deepBad", tainted);
			}).toThrow(/METADATA_KEY_INVALID/);
		});
	});
});
